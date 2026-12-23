import Converter from '../../conversion/Converter';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {MapElements} from '../../processing/MapElements';
import {featureSwitches} from '../../constants/featureswitches';
import {processLinks} from '../../utils/mapProcessing';
import type {MapLinks,MapAnchors} from '../../types/base';
const flags = {...featureSwitches,enableNewPipelines:true};
const parse = (source:string) => new UnifiedConverter(flags).parse(source);
const links = (map:ReturnType<typeof parse>) => processLinks(map.links as MapLinks[],new MapElements(map),map.anchors as unknown as MapAnchors[],true).flatMap(group=>group.links);
describe('native reference integrity',()=>{
    test.each([
        ['component A [0.8,0.2]','component A [0.4,0.6]'],
        ['component A [0.4,0.6]','component A [0.8,0.2]'],
        ['anchor A [0.8,0.2]','component A [0.4,0.6]'],
    ])('ambiguous declarations do not project arbitrary links: %s / %s', (first,second)=>{
        const source=[first,second,'component B [0.5,0.4]','// comment','A->B','evolve A 0.9'].join('\n');
        const map=parse(source);
        expect(map.errors).toEqual(expect.arrayContaining([
            expect.objectContaining({line:4,name:expect.stringMatching(/ambiguous.*A/i)}),
            expect.objectContaining({line:5,name:expect.stringMatching(/ambiguous.*A/i)}),
        ]));
        expect(new Converter(flags).parse(source).errors).toEqual(map.errors);
        expect(map.links).toHaveLength(1);
        expect(links(map)).toHaveLength(0);
        expect(new MapElements(map).getEvolvedComponents()).toHaveLength(0);
    });
    test('duplicate standalone declarations are diagnosed even before a link is added',()=>{
        const map=parse('component A [0.8,0.2]\ncomponent A [0.4,0.6]');
        expect(map.components).toHaveLength(2);
        expect(map.errors.map(e=>e.line)).toEqual([0,1]);
        expect(map.errors.every(e=>/Ambiguous declaration "A"/.test(e.name))).toBe(true);
    });
    test('diagnostic row is zero-based for Ace while human source and candidate lines are one-based',()=>{
        const source=['/* comment','continued */','component A [0.8,0.2]','// a preserved line',
            'component A [0.4,0.6]','A->Missing','evolve Missing 0.9'].join('\r\n');
        const map=parse(source);
        expect(map.errors).toEqual(expect.arrayContaining([
            {line:2,name:expect.stringMatching(/Ambiguous declaration "A".*source line 3.*declarations at lines 3, 5/)},
            {line:4,name:expect.stringMatching(/Ambiguous declaration "A".*source line 5.*declarations at lines 3, 5/)},
            {line:5,name:expect.stringMatching(/Ambiguous link source reference "A".*source line 6.*declarations at lines 3, 5/)},
            {line:5,name:expect.stringMatching(/Missing link target reference "Missing".*source line 6/)},
            {line:6,name:expect.stringMatching(/Missing evolve source reference "Missing".*source line 7/)},
        ]));
        expect(parse('Missing->A\ncomponent A [0.8,0.2]').errors).toEqual([
            {line:0,name:expect.stringMatching(/Missing link source reference "Missing".*source line 1/)},
        ]);
    });
    test('normalized fallback works only for a unique target; exact case wins across states',()=>{
        const map=parse('component A [0.8,0.2]\ncomponent a [0.4,0.6]\ncomponent B [0.5,0.4]\nA->B\na->B\nA ->B\nevolve A 0.8');
        expect(map.errors).toEqual([]);
        expect(links(map).filter(l=>l.link.start==='a').every(l=>l.startElement.name==='a')).toBe(true);
        const fallback=parse('component Customer [0.8,0.2]\ncomponent B [0.5,0.4]\ncustomer->B');
        expect(fallback.errors).toEqual([]);
        expect(links(fallback).some(l=>l.startElement.name==='Customer')).toBe(true);
    });
    test('missing link and evolve remain in parsed model but are explicit errors',()=>{
        const map=parse('component A [0.8,0.2]\n\nA->Missing\nevolve Missing 0.9');
        expect(map.errors).toEqual(expect.arrayContaining([
            expect.objectContaining({line:2,name:expect.stringMatching(/missing.*Missing/i)}),
            expect.objectContaining({line:3,name:expect.stringMatching(/missing.*Missing/i)}),
        ]));
        expect(map.links).toHaveLength(1); expect(map.evolved).toHaveLength(1); expect(links(map)).toHaveLength(0);
    });
    test('pipeline child duplicates are ambiguous, header overlay is not a duplicate',()=>{
        const source=['component Platform [0.8,0.5]','pipeline Platform [0.2,0.8]','{','component Child [0.3]','component Child [0.7]','}','component B [0.5,0.4]','Child->B','Platform->B','evolve Child 0.9'].join('\n');
        const map=parse(source);
        expect(map.errors).toEqual(expect.arrayContaining([
            expect.objectContaining({line:7,name:expect.stringMatching(/ambiguous.*Child/i)}),
            expect.objectContaining({line:9,name:expect.stringMatching(/ambiguous.*Child/i)}),
        ]));
        expect(map.errors.find(e=>e.line===8)).toBeUndefined();
        expect(links(map).some(l=>l.link.start==='Child')).toBe(false);
        expect(links(map).some(l=>l.link.start==='Platform')).toBe(true);
    });
    test('exact case-sensitive targets, parallel declarations and named future alias remain valid',()=>{
        const map=parse('component A [0.8,0.2]\ncomponent a [0.4,0.6]\ncomponent B [0.5,0.4]\nA->B\na->B\nA->B; context\nevolve B->Future 0.8');
        expect(map.errors).toEqual([]);
        const projected=links(map);
        expect(projected.filter(l=>l.link.start==='A').every(l=>l.startElement.maturity===0.2)).toBe(true);
        expect(projected.filter(l=>l.link.start==='a').every(l=>l.startElement.maturity===0.6)).toBe(true);
        expect(map.links).toHaveLength(3);
        expect(new MapElements(map).getEvolvedComponents()).toHaveLength(1);
    });
});
