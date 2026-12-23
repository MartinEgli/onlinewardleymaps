import Converter from '../../conversion/Converter';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {IProvideFeatureSwitches} from '../../types/base';
import {MapElements} from '../../processing/MapElements';

const switches = {enableNewPipelines: true} as IProvideFeatureSwitches;
const convert = (source: string) => new UnifiedConverter(switches).parse(source);

describe('native coordinate validation', () => {
    test.each([
        'component Broken [NaN,0.2]',
        'component Broken [broken]',
        'component Broken [1.2,0.2]',
        'component Broken [0.3,Infinity]',
        'component Broken [0.3,-0.1]',
        'component Broken [0.3,0.2garbage]',
        'component Broken [0.3,0.2,0.4]',
        'component Broken [0.3,]',
        'component Broken [0.3,0.2',
        'anchor Broken [NaN,0.2]',
        'submap Broken [0.2,1.1]',
        'note Broken [NaN,0.2]',
        'accelerator Broken [0.2,Infinity]',
        'deaccelerator Broken [bad,0.4]',
        'pioneers [0.75,0.35,NaN,0.5]',
        'settlers [0.75,0.35,0.5]',
        'townplanners [1.2,0.35]',
        'annotations [NaN,0.1]',
        'annotation 7 [[NaN,0.4]] Review',
        'annotation 7 [[0.8,0.4],[0.2,1.1]] Review',
        'annotation 7 [[0.8,0.4],[]] Review',
        'pipeline Broken [0.2,Infinity]',
    ])('diagnoses explicitly invalid coordinates on the physical source line: %s', statement => {
        const source = 'title Example\r\n/* comment\r\ncontinued */\r\n' + statement + '\r\ncomponent Valid [0.8,0.2]';
        const result = convert(source);
        expect(result.errors).toEqual(expect.arrayContaining([
            expect.objectContaining({line: 3, name: expect.stringMatching(/invalid coordinates on source line 4/i)}),
        ]));
        expect(new Converter(switches).parse(source).errors).toEqual(result.errors);
        expect(result.components).toEqual([expect.objectContaining({name: 'Valid', line: 5, visibility: 0.8, maturity: 0.2})]);
        expect(new MapElements(result).getMergedComponents().map(x => x.name)).toContain('Valid');
        expect(new MapElements(result).getMergedComponents().map(x => x.name)).not.toContain('Broken');
    });

    test.each([
        'component Broken [0.3,0.2]]',
        'annotation 7 [[0.3,0.2]]] Review',
    ])('rejects consecutive extra closing brackets: %s', statement => {
        expect(convert(statement).errors).toEqual([
            expect.objectContaining({line: 0, name: expect.stringMatching(/invalid coordinates.*source line 1/i)}),
        ]);
    });

    test.each([
        'component Broken [0.8,0.2] label [NaN,16]',
        'component Broken [0.8,0.2] label [1e309,16]',
        'component Broken [0.8,0.2] label [9]',
        'component Broken [0.8,0.2] label [9,16,17]',
        'component Broken [0.8,0.2] label [9,16',
        'component Broken [0.8,0.2] label [9,16]]',
        'component Broken [0.8,0.2] label invalid',
        'component Broken [0.8,0.2] label[9,16]',
        'component "Broken" label[0.2,0.3]',
        'component "Broken" label [0.2,0.3]',
        'evolve Broken 0.8 label [NaN,16]',
    ])('diagnoses malformed pixel offsets instead of projecting invalid geometry: %s', statement => {
        const map = convert(statement + '\ncomponent Valid [0.2,0.3]');
        expect(map.errors).toEqual([
            expect.objectContaining({line: 0, name: expect.stringMatching(/invalid label offset.*source line 1/i)}),
        ]);
        expect(map.components.map(x => x.name)).toEqual(['Valid']);
        expect(map.evolved).toHaveLength(0);
    });

    test('retains the historically recognized adjacent label token', () => {
        const map = convert('component A [0.8,0.2]label [9,16]');
        expect(map.errors).toEqual([]);
        expect(map.components[0].label).toEqual({x: 9, y: 16});
    });

    test('quoted label-like name is literal; only an actual suffix changes label pixels', () => {
        const source = [
            'component "Literal label [9,16]" [0.8,0.2]',
            'component "With label [9,16]" [0.6,0.4] label [-20.5,25]',
            'component Plain label [0.3,0.2]',
            'component A [0.8,0.6]',
            'evolve A 0.9 label [-12,19.5]',
        ].join('\n');
        const map = convert(source);
        expect(map.errors).toEqual([]);
        expect(map.components[0]).toMatchObject({name: 'Literal label [9,16]', visibility: 0.8, maturity: 0.2, label: {x: 5, y: -10}});
        expect(map.components[1]).toMatchObject({name: 'With label [9,16]', label: {x: -20.5, y: 25}});
        // Native syntax permits the literal unquoted name "Plain label"; the first
        // bracket is the primary coordinate, not an omitted-location label offset.
        expect(map.components[2]).toMatchObject({name: 'Plain label', visibility: 0.3, maturity: 0.2, label: {x: 5, y: -10}});
        expect(map.evolved[0].label).toEqual({x: -12, y: 19.5});
    });

    test('preserves sketch defaults, boundaries, quoted names, comments and signed pixel label offsets', () => {
        const result = convert([
            'component Sketch',
            'component EmptySketch []',
            'component "Quoted [text]" [0,1] label [-9,16]',
            'anchor User [1,.25] // [NaN,0.4]',
            'component Zero [0.0,0.0] /* [bad] */',
            'pioneers [0.7,0.2,0.2,1]',
            'annotation 7 [[0.8,0.4],[0.2,0.1]] Review [2026]',
        ].join('\n'));
        expect(result.errors).toEqual([]);
        expect(result.components).toEqual(expect.arrayContaining([
            expect.objectContaining({name: 'Sketch', visibility: 0.9, maturity: 0.1}),
            expect.objectContaining({name: 'EmptySketch', visibility: 0.9, maturity: 0.1}),
            expect.objectContaining({visibility: 0, maturity: 1, label: {x: -9, y: 16}}),
            expect.objectContaining({name: 'Zero', visibility: 0, maturity: 0}),
        ]));
        expect(result.anchors[0]).toMatchObject({visibility: 1, maturity: 0.25});
        expect(result.annotations[0].occurances).toEqual([{visibility: 0.8, maturity: 0.4}, {visibility: 0.2, maturity: 0.1}]);
    });

    test('preserves one-coordinate pipeline members and rejects malformed explicit members', () => {
        const valid = [
            'component Platform [0.8,0.5]', 'pipeline Platform [0.2,0.8]', '{',
            ' component Old [0] label [-5,15]', ' component Future [1]', '}',
            'component Outside [0.4,0.5]',
        ].join('\n');
        expect(convert(valid).errors).toEqual([]);
        expect(convert(valid).pipelines[0].components.map(x => x.maturity)).toEqual([0,1]);
        const invalid = valid.replace('component Future [1]', 'component Future [NaN]');
        const result = convert(invalid);
        expect(result.errors).toEqual(expect.arrayContaining([expect.objectContaining({line: 4, name: expect.stringMatching(/invalid coordinates on source line 5/i)})]));
        expect(result.pipelines[0].components.map(x => x.name)).toEqual(['Old']);
        expect(result.components.find(x => x.name === 'Outside')?.line).toBe(7);
    });

    test('does not mistake unquoted link names or text in a comment for coordinates', () => {
        const result = convert('component Service [0.8,0.2]\ncomponent Other [0.3,0.4]\nService->Other; context [bad]\n// component Ignored [bad]');
        expect(result.errors).toEqual([]);
        expect(result.links).toHaveLength(1);
    });
});
