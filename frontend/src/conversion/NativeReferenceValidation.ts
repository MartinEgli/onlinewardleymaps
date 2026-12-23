import type {MapParseError,WardleyMap} from '../types/base';
import {normalizeComponentName} from '../utils/componentNameMatching';

interface NamedDeclaration {name:string;line?:number}
interface ResolvedReference {status:'resolved'|'ambiguous'|'missing';name?:string;lines:number[]}

/** Resolve source declarations, never projected future IDs or pipeline header overlays. A
 * unique historical normalized-name fallback is allowed only when no exact name exists. */
export class NativeReferenceIndex {
    private readonly exact = new Map<string,NamedDeclaration[]>();
    private readonly normalized = new Map<string,NamedDeclaration[]>();
    private readonly primary = new Map<string,NamedDeclaration[]>();
    constructor(primaryDeclarations:readonly NamedDeclaration[], members:readonly NamedDeclaration[] = []) {
        for (const d of primaryDeclarations) {
            this.add(this.primary,d.name,d);
        }
        for (const d of [...primaryDeclarations,...members]) {
            if (!d.name) continue;
            this.add(this.exact,d.name,d);
            this.add(this.normalized,normalizeComponentName(d.name),d);
        }
    }
    private add(index:Map<string,NamedDeclaration[]>, key:string, d:NamedDeclaration) {
        const existing=index.get(key)??[];
        // The two extraction strategies can represent one physical source declaration.
        if (!existing.some(e=>d.line!==undefined && e.line===d.line && e.name===d.name)) existing.push(d);
        index.set(key,existing);
    }
    resolve(name:string,allowFallback=true):ResolvedReference {
        return this.result(this.exact.get(name)??(allowFallback?this.normalized.get(normalizeComponentName(name)):undefined)??[]);
    }
    /** Preserve explicit legacy precedence of one ordinary source over a pipeline member
     * for evolve only; two ordinary declarations are still ambiguous. */
    resolveEvolve(name:string):ResolvedReference {
        return this.primary.has(name)?this.result(this.primary.get(name)??[]):this.resolve(name,false);
    }
    /** Duplicate names within the same declaration tier are never uniquely addressable.
     * Cross-tier clashes remain reference-specific for historical evolve precedence. */
    duplicateDeclarations():MapParseError[] {
        const errors:MapParseError[]=[];
        for(const [name,matches] of this.exact) {
            const primary=this.primary.get(name)??[];
            const members=matches.filter(d=>!primary.some(p=>p.line===d.line && p.name===d.name));
            for(const tier of [primary,members]) {
                if(tier.length<2) continue;
                const lines=tier.map(d=>d.line).filter((n):n is number=>typeof n==='number').sort((a,b)=>a-b);
                for(const line of lines) errors.push({line:line-1,name:'Ambiguous declaration '+JSON.stringify(name)+' on source line '+line+' (declarations at lines '+lines.join(', ')+')'});
            }
        }
        return errors;
    }
    private result(matches:readonly NamedDeclaration[]):ResolvedReference {
        const lines=matches.map(d=>d.line).filter((n):n is number=>typeof n==='number').sort((a,b)=>a-b);
        return matches.length===1?{status:'resolved',name:matches[0].name,lines}:{status:matches.length?'ambiguous':'missing',lines};
    }
}

export function validateNativeReferences(map:WardleyMap):MapParseError[] {
    const isDeclaration=(value:unknown):value is NamedDeclaration =>
        typeof value==='object' && value!==null && 'name' in value && typeof value.name==='string' &&
        'line' in value && typeof value.line==='number';
    const members=map.pipelines.flatMap(p=>Array.isArray(p.components)?p.components.filter(isDeclaration):[]);
    const index=new NativeReferenceIndex([...map.elements,...map.anchors,...map.submaps].filter(isDeclaration),members);
    const errors:MapParseError[]=index.duplicateDeclarations();
    const diagnose=(name:string,row:number,kind:string,allowFallback:boolean)=>{
        const result=allowFallback?index.resolve(name):index.resolveEvolve(name);
        if(result.status==='resolved') return;
        const locations=result.lines.length?' (declarations at lines '+result.lines.join(', ')+')':'';
        // Ace consumes zero-based physical rows. Declaration and candidate
        // line numbers in the human diagnostic are one-based.
        const description=(result.status==='ambiguous'?'Ambiguous ':'Missing ')+kind+' reference '+JSON.stringify(name);
        errors.push({line:row,name:description+' on source line '+(row+1)+locations});
    };
    for(const link of map.links) {
        const line=(link as typeof link & {line?:number}).line;
        if(typeof line!=='number') continue;
        diagnose(link.start,line,'link source',true);
        diagnose(link.end,line,'link target',true);
    }
    for(const evolve of map.evolved) {
        if(isDeclaration(evolve)) diagnose(evolve.name,evolve.line!-1,'evolve source',false);
    }
    return errors.sort((a,b)=>a.line-b.line || (a.name<b.name?-1:a.name>b.name?1:0));
}
