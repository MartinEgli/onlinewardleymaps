import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {MapElements} from '../../processing/MapElements';
import {processLinks} from '../../utils/mapProcessing';
import {featureSwitches} from '../../constants/featureswitches';
import type {MapAnchors, MapLinks} from '../../types/base';

const parse = (lines: string[], enableNewPipelines = true) =>
    new UnifiedConverter({...featureSwitches, enableNewPipelines}).parse(lines.join('\r\n'));
const projectedLinks = (map: ReturnType<typeof parse>) =>
    processLinks(map.links as MapLinks[], new MapElements(map), map.anchors as unknown as MapAnchors[], true)
        .flatMap(group => group.links);

describe('native lossless validation integration', () => {
    test.each([
        ['pipeline P [0.2,0.8]', '{', 'component Loose [0.3]', 'component Valid [0.4,0.8]'],
        ['{', 'component Loose [0.3]', '}', 'component Valid [0.4,0.8]'],
        ['pipeline P [0.2,0.8]', '{', '{bad', 'component Loose [0.3]', '}', 'component Valid [0.4,0.8]'],
    ])('a malformed block never permits a one-coordinate loose component', (...lines) => {
        const map = parse(lines);
        const looseRow = lines.findIndex(line => line.startsWith('component Loose'));
        const validRow = lines.findIndex(line => line.startsWith('component Valid'));
        expect(map.errors).toEqual(expect.arrayContaining([
            {line: looseRow, name: expect.stringMatching(/Invalid coordinates/i)},
        ]));
        expect(map.components).toEqual([expect.objectContaining({name: 'Valid', line: validRow + 1})]);
        expect(map.pipelines.flatMap(p => p.components)).toEqual([]);
    });

    test('invalid pipeline header diagnoses malformed owned child but cannot expose either as loose nodes', () => {
        const map = parse([
            'component Platform [0.8,0.5]',
            'pipeline Platform [NaN,0.8]',
            '{',
            ' component Hidden [0.3]',
            ' component Broken [NaN]',
            ' note Hidden note [0.8,0.4]',
            ' evolve Hidden 0.9',
            '}',
            'component Valid [0.4,0.8]',
            'Platform->Valid',
        ]);
        expect(map.errors).toEqual([
            {line: 1, name: expect.stringMatching(/Invalid coordinates/i)},
            {line: 4, name: expect.stringMatching(/Invalid coordinates/i)},
        ]);
        expect(map.components.map(c => [c.name, c.line])).toEqual([['Platform', 1], ['Valid', 9]]);
        expect(map.pipelines).toEqual([]);
        expect(map.evolved).toEqual([]);
        expect(map.notes).toEqual([]);
        expect(projectedLinks(map).length).toBeGreaterThan(0);
    });

    test('valid block retains valid sibling and rejects malformed member without shifting physical lines', () => {
        const map = parse([
            'component P [0.8,0.4]',
            'pipeline P [0.2,0.8]',
            '{',
            ' component "Member { } label [9,16]" [0.3] label [-20,25]',
            ' component Broken [0.3] label [NaN,1]',
            ' component Other [0.6]',
            '}',
            'component B [0.4,0.8]',
            'B->Broken',
            'B->Other',
        ]);
        expect(map.errors).toEqual(expect.arrayContaining([
            {line: 4, name: expect.stringMatching(/Invalid label offset/i)},
            {line: 8, name: expect.stringMatching(/Missing link target reference "Broken".*source line 9/i)},
        ]));
        expect(map.pipelines[0].components).toEqual([
            expect.objectContaining({name: 'Member { } label [9,16]', line: 4, maturity: 0.3, label: {x: -20, y: 25}}),
            expect.objectContaining({name: 'Other', line: 6, maturity: 0.6}),
        ]);
        expect(map.components.find(c => c.name === 'B')?.line).toBe(8);
        expect(projectedLinks(map).every(link => link.endElement.name !== 'Broken')).toBe(true);
        expect(projectedLinks(map).some(link => link.endElement.name === 'Other')).toBe(true);
    });

    test('literal brace names retain both exact physical declarations; ambiguous edge is never projected', () => {
        const map = parse([
            'component "A { }" [0.8,0.2]',
            'note Example } [0.3,0.4]',
            'component "A { }" [0.4,0.6]',
            'component B [0.3,0.7]',
            '"A { }"->B',
        ]);
        expect(map.components.map(c => [c.name, c.line])).toEqual([['A { }',1],['A { }',3],['B',4]]);
        expect(map.errors).toEqual(expect.arrayContaining([
            {line: 0, name: expect.stringMatching(/Ambiguous declaration.*source line 1.*lines 1, 3/)},
            {line: 2, name: expect.stringMatching(/Ambiguous declaration.*source line 3.*lines 1, 3/)},
            {line: 4, name: expect.stringMatching(/Ambiguous link source.*source line 5.*lines 1, 3/)},
        ]));
        expect(projectedLinks(map)).toEqual([]);
    });

    test('legacy pipeline source coordinates remain valid with new projection disabled', () => {
        const map = parse(['component P [0.8,0.4]', 'pipeline P [0.2,0.8]', '{', 'component Child [0.3]', '}', 'component B [0.4,0.8]'], false);
        expect(map.errors).toEqual([]);
        expect(map.components.map(c => [c.name, c.line])).toEqual([['P',1],['B',6]]);
    });
});
