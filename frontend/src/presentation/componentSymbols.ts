import type {ComponentPresentationSymbol, MapParseError, WardleyMap} from '../types/base';
import {unescapeComponentNameFromMapText} from '../utils/componentNameMatching';

interface Selector {
    name: string;
    symbol?: ComponentPresentationSymbol['symbol'];
    row: number;
}

const selectorPattern = /^symbol\s+component\s+("(?:[^"\\\x00-\x1f]|\\["\\nrt[\]])*")(?:\s+(.*))?$/;

function diagnostic(row: number, detail: string): MapParseError {
    return {line: row, name: 'Invalid symbol directive on source line ' + (row + 1) + ': ' + detail};
}

function isStandaloneDirective(text: string): boolean {
    if (!/^symbol(?:\s|$)/.test(text)) return false;
    // A quoted component selector is explicit syntax, even when its tail is malformed.
    if (/^symbol\s+component\s+"/.test(text)) return true;
    // A native dependency may have a historical name starting with "symbol".
    // Quoted names are masked, and context is excluded when detecting an operator.
    const unquoted = text.replace(/"(?:\\.|[^"\\])*"/g, ' ');
    return !/(?:->|\+<>|\+>|\+<|\+')/.test(unquoted.split(';', 1)[0]);
}

/** Preserve physical rows and let all unrelated native extraction strategies operate as before. */
export function extractComponentSymbols(data: string): {mapText: string; selectors: Selector[]; errors: MapParseError[]} {
    const selectors: Selector[] = [];
    const errors: MapParseError[] = [];
    const lines = data.split('\n').map((line, row) => {
        const text = line.trim();
        if (!isStandaloneDirective(text)) return line;
        const match = text.match(selectorPattern);
        if (!match) {
            errors.push(diagnostic(row, 'use symbol component "name" data|knowledge'));
            return '';
        }
        const name = unescapeComponentNameFromMapText(match[1]);
        const symbol = match[2] === 'data' || match[2] === 'knowledge' ? match[2] : undefined;
        if (!symbol || !name) errors.push(diagnostic(row, 'use a non-empty quoted name and data or knowledge'));
        if (name) selectors.push({name, symbol, row});
        return '';
    });
    return {mapText: lines.join('\n'), selectors, errors};
}

interface OrdinaryCandidate {
    name: string;
    inertia?: boolean;
    evolving?: boolean;
    evolved?: boolean;
    pseudoComponent?: boolean;
    pipeline?: boolean;
    decorators?: Record<string, boolean>;
}

export function resolveComponentSymbols(map: WardleyMap, selectors: readonly Selector[]): {symbols: ComponentPresentationSymbol[]; errors: MapParseError[]} {
    const symbols: ComponentPresentationSymbol[] = [];
    const errors: MapParseError[] = [];
    const counts = new Map<string, number>();
    for (const selector of selectors) counts.set(selector.name, (counts.get(selector.name) ?? 0) + 1);
    const forbidden = new Set<string>([...map.anchors, ...map.submaps].map(node => node.name));
    for (const pipeline of map.pipelines) {
        if (typeof pipeline.name === 'string') forbidden.add(pipeline.name);
        if (Array.isArray(pipeline.components)) {
            for (const child of pipeline.components) {
                if (child && typeof child.name === 'string') forbidden.add(child.name);
            }
        }
    }
    for (const evolved of map.evolved) {
        if (typeof evolved.name === 'string') forbidden.add(evolved.name);
        if (typeof evolved.override === 'string') forbidden.add(evolved.override);
    }
    for (const paint of map.presentation.elementPaint ?? []) {
        if (paint.kind === 'component') forbidden.add(paint.name);
    }
    const candidates = new Map<string, OrdinaryCandidate[]>();
    for (const element of map.elements as OrdinaryCandidate[]) {
        const existing = candidates.get(element.name) ?? [];
        existing.push(element);
        candidates.set(element.name, existing);
    }
    for (const {name, symbol, row} of selectors) {
        if (counts.get(name)! > 1) {
            errors.push(diagnostic(row, 'duplicate selector'));
            continue;
        }
        if (!symbol) continue;
        const matching = candidates.get(name) ?? [];
        const node = matching[0];
        if (matching.length !== 1 || forbidden.has(name) || node.inertia || node.evolving || node.evolved ||
            node.pseudoComponent || node.pipeline || Object.values(node.decorators ?? {}).some(Boolean)) {
            errors.push(diagnostic(row, 'target must be one undecorated ordinary component without conflicting presentation'));
            continue;
        }
        if (map.presentation.style !== 'plain') {
            errors.push(diagnostic(row, 'standard symbols require the plain style'));
            continue;
        }
        symbols.push({name, symbol});
    }
    return {symbols, errors};
}
