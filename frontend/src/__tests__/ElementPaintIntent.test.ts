import {UnifiedConverter} from '../conversion/UnifiedConverter';
import {featureSwitches} from '../constants/featureswitches';
import {extractElementPaint} from '../presentation/elementPaint';

const parse = (text: string) => new UnifiedConverter(featureSwitches).parse(text);
const source = 'component A [0.8, 0.2]\ncomponent B [0.5, 0.6]\nA->B';

describe('malformed element paint intent is not a dependency (#17)', () => {
    test.each([
        'paint link A->B stroke #123',
        'paint link A B stroke #12',
        'paint component A fill #abc',
        'paint link A->B stroke #nothex',
        'paint link A->B stroke url(local)',
    ])('rejects explicit paint intent with unquoted names: %s', malformed => {
        const original = parse(source);
        const changed = parse(source + '\n' + malformed);
        expect(changed.errors).toEqual([{line: 4, name: expect.stringContaining('Invalid paint directive')}]);
        expect(changed.presentation.elementPaint).toBeUndefined();
        expect(changed.links).toEqual(original.links);
        expect(changed.components).toEqual(original.components);
        const extracted = extractElementPaint(source + '\n' + malformed + '\nA->B');
        expect(extracted.mapText).toBe(source + '\n\nA->B');
        expect(extracted.paints).toEqual([]);
        expect(extracted.errors).toHaveLength(1);
    });

    test.each([
        ['paint link A', 'B'],
        ['paint component A', 'B'],
        ['paint link A', 'B stroke review'],
        ['paint component A', 'B fill level'],
        ['paint link', 'B'],
        ['paint link A', 'B #123'], // A color-like suffix alone does not identify a paint field.
    ])('preserves historical link names %s -> %s', (start, end) => {
        const mapText = 'component ' + start + ' [0.8,0.2]\ncomponent ' + end + ' [0.5,0.6]\n' + start + '->' + end;
        expect(extractElementPaint(mapText).mapText).toBe(mapText);
        const result = parse(mapText);
        expect(result.errors).toEqual([]);
        expect(result.links).toHaveLength(1);
        expect(result.links[0]).toMatchObject({start, end});
        expect(result.presentation.elementPaint).toBeUndefined();
    });

    test.each([
        ['paint link A->"B stroke #123"', 'B stroke #123'],
        ['paint link A->B; stroke #123', 'B'],
        ["paint link A+'stroke #123'>B", 'B'],
        ['"paint link A"->B stroke #123', 'B stroke #123'],
    ])('keeps quoted names, flow labels and dependency context: %s', (line,end) => {
        expect(extractElementPaint(line).mapText).toBe(line);
        expect(extractElementPaint(line).errors).toEqual([]);
        const mapText = 'component paint link A [0.8,0.2]\ncomponent '+end+' [0.4,0.6]\n'+line;
        expect(parse(mapText).errors).toEqual([]);
        expect(parse(mapText).links).toHaveLength(1);
        expect(parse(mapText).links[0]).toMatchObject({start:'paint link A',end});
    });

    test('valid quoted paint syntax remains separate from semantic links', () => {
        const result = parse(source + '\npaint link "A" "B" stroke #123\npaint component "A" fill #abcdef');
        expect(result.errors).toEqual([]);
        expect(result.links).toEqual(parse(source).links);
        expect(result.presentation.elementPaint).toEqual([
            {kind: 'link', start: 'A', end: 'B', stroke: '#123'},
            {kind: 'component', name: 'A', fill: '#abcdef'},
        ]);
    });
});
