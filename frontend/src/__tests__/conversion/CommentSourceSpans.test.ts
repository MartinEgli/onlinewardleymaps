import Converter from '../../conversion/Converter';
import {scanComments} from '../../conversion/CommentScanner';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {IProvideFeatureSwitches} from '../../types/base';

const switches = {enableNewPipelines: false} as IProvideFeatureSwitches;
const parse = (source: string) => new UnifiedConverter(switches).parse(source);

describe('map comment source spans (issue #56)', () => {
    test('a complete block comment on one line does not swallow the rest of the map', () => {
        const map = parse('/* comment */\ncomponent A [0.8,0.2]\ncomponent B [0.4,0.5]');
        expect(map.components.map(({name, line}) => ({name, line}))).toEqual([
            {name: 'A', line: 2},
            {name: 'B', line: 3},
        ]);
        expect(map.errors).toEqual([]);
    });

    test.each(['\n', '\r\n'])('preserves original line identities across blocks and line comments (%j)', newline => {
        const source = [
            '/* comment',
            'component Hidden [0.1,0.1]',
            '*/',
            '// comment',
            'component A [0.8,0.2]',
            'component B [0.4,0.5]',
            'A->B',
        ].join(newline);
        const map = parse(source);
        expect(map.components.map(({name, line}) => ({name, line}))).toEqual([
            {name: 'A', line: 5},
            {name: 'B', line: 6},
        ]);
        expect(map.links).toHaveLength(1);
        expect(map.errors).toEqual([]);
        expect(new Converter(switches).stripComments(source).split('\n')).toHaveLength(7);
    });

    test('keeps code before and after multiple block comments on a source line', () => {
        const map = parse(
            '/* start */component A /* label */[0.8,0.2] /* end */\n/* before\ninside */component B [0.4,0.5]\nA->B // relationship',
        );
        expect(map.components.map(({name, line}) => ({name, line}))).toEqual([
            {name: 'A', line: 1},
            {name: 'B', line: 3},
        ]);
        expect(map.links).toHaveLength(1);
        expect(map.links[0]).toMatchObject({start: 'A', end: 'B'});
        expect(map.errors).toEqual([]);
    });

    test('preserves comment markers within a quoted component name and URL address', () => {
        const map = parse(
            'component "A // B /* C */" [0.8,0.2]\nurl Reference [https://example.invalid/a/*/b?q=//] // external reference\ncomponent B [0.4,0.5]',
        );
        expect(map.components.map(({name, line}) => ({name, line}))).toEqual([
            {name: 'A // B /* C */', line: 1},
            {name: 'B', line: 3},
        ]);
        expect(map.urls).toEqual([expect.objectContaining({url: 'https://example.invalid/a/*/b?q=//'})]);
        expect(map.errors).toEqual([]);
    });

    test('keeps a title after a leading block and ignores a trailing comment', () => {
        const map = parse('/* comment */ title Example Map // comment\ncomponent A [0.8,0.2]');
        expect(map.title).toBe('Example Map');
        expect(map.components[0]).toMatchObject({name: 'A', line: 2});
        expect(map.errors).toEqual([]);
    });

    test('keeps quoted escape sequences and named flow content intact when scanning', () => {
        const source = 'component "A \\"quoted\\" // label" [0.8,0.2]\nA+\'cash // value\'>B // annotation';
        const scanner = new Converter(switches);
        expect(scanner.stripComments(source)).toBe('component "A \\"quoted\\" // label" [0.8,0.2]\nA+\'cash // value\'>B ');
    });

    test('reports an unterminated block at its actual opening line', () => {
        const map = parse('component A [0.8,0.2]\n/* complete */\n/* unfinished\ncomponent Hidden [0.4,0.5]');
        expect(map.components.map(({name, line}) => ({name, line}))).toEqual([{name: 'A', line: 1}]);
        expect(map.errors).toEqual([{line: 3, name: 'Unterminated block comment'}]);
    });
});

describe('optional physical comment spans for source-preserving deletions', () => {
    test('tracks raw live code only, preserving quoted markers and excluding synthetic separators and CRLF', () => {
        const source = '/* before */evolve "A // B"/* middle */->Beta 0.7 // after\r\n/* open\r\nclose */component C [0.5,0.5]\r\n';
        const scanned = scanComments(source, true);
        expect(scanned.mapText).toBe(scanComments(source).mapText);
        expect(scanned.errors).toEqual([]);
        expect(scanComments(source)).not.toHaveProperty('sourceSpans');
        const lines = source.split('\n');
        expect(scanned.sourceSpans?.map((line, i) => ({
            hasComment: line.hasComment,
            code: line.code.map(span => lines[i].slice(span.start, span.end)),
        }))).toEqual([
            {hasComment: true, code: ['evolve "A // B"', '->Beta 0.7 ']},
            {hasComment: true, code: []},
            {hasComment: true, code: ['component C [0.5,0.5]']},
            {hasComment: false, code: []},
        ]);
    });
});