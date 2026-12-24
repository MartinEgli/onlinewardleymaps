import {extractComponentSymbols} from '../../presentation/componentSymbols';

const formatError = (line: number) => ({
    line, name: 'Invalid symbol directive on source line ' + (line + 1) + ': use symbol component "name" data|knowledge',
});
const selectorError = (line: number) => ({
    line, name: 'Invalid symbol directive on source line ' + (line + 1) + ': use a non-empty quoted name and data or knowledge',
});

describe('standard symbol extraction: finite-format compatibility', () => {
    it('retains physical row positions, non-directive bytes and trailing newline', () => {
        const input = 'title Example\r\n\tsymbol\tcomponent\t"Notes"\tknowledge\r\n\n  component Other [0.2, 0.3]\r\n';
        expect(extractComponentSymbols(input)).toEqual({
            mapText: 'title Example\r\n\n\n  component Other [0.2, 0.3]\r\n',
            selectors: [{name: 'Notes', symbol: 'knowledge', row: 1}], errors: [],
        });
    });
    it.each([
        ['symbol component "Records" data', 'Records', 'data'],
        ['  symbol  component\t"Two Words"  knowledge  ', 'Two Words', 'knowledge'],
        ['symbol\u00a0component\u00a0"Änderung"\u00a0data', 'Änderung', 'data'],
        ['symbol component "A\\nB" knowledge', 'A\nB', 'knowledge'],
        ['symbol component "A\\tB" data', 'A\tB', 'data'],
        ['symbol component "A\\[B\\]" data', 'A[B]', 'data'],
        ['symbol component "A\\"B" knowledge', 'A"B', 'knowledge'],
        ['symbol component "A\\\\B" data', 'A\\B', 'data'],
        ['symbol component "A; B" data', 'A; B', 'data'],
        ['symbol component "A -> B" knowledge', 'A -> B', 'knowledge'],
    ])('accepts finite valid selector spelling %s', (directive, name, symbol) => {
        expect(extractComponentSymbols(directive)).toEqual({
            mapText: '', selectors: [{name, symbol, row: 0}], errors: [],
        });
    });
    it.each([
        'symbol component Notes data',
        'symbol component "Notes',
        'symbol component "A\\q" data',
        'symbol component "A\tB" data',
        'symbol component "Notes"data',
        'symbol',
    ])('diagnoses malformed directive %s without a selector', directive => {
        expect(extractComponentSymbols(directive)).toEqual({
            mapText: '', selectors: [], errors: [formatError(0)],
        });
    });
    it.each([
        'symbol component "Notes"',
        'symbol component "Notes" DATA',
        'symbol component "Notes" data extra',
        'symbol component "Notes" data -> Other',
    ])('retains the decoded nonempty invalid selector for diagnostics %s', directive => {
        expect(extractComponentSymbols(directive)).toEqual({
            mapText: '', selectors: [{name: 'Notes', symbol: undefined, row: 0}], errors: [selectorError(0)],
        });
    });
    it('diagnoses empty quoted names without a selector', () => {
        expect(extractComponentSymbols('symbol component "" data')).toEqual({
            mapText: '', selectors: [], errors: [selectorError(0)],
        });
    });
    it.each([
        'symbol Warehouse -> Other',
        'symbol Warehouse +> Other',
        'symbol "Two Words" -> Other; context',
        '"symbol Warehouse" -> Other',
        'symbolic text',
        'Symbol component "Notes" data',
    ])('preserves unrelated native syntax %s byte-for-byte', line => {
        expect(extractComponentSymbols(line)).toEqual({mapText: line, selectors: [], errors: []});
    });
    it('does not use masked quoted operator or context text as a native operator', () => {
        expect(extractComponentSymbols('symbol note "A -> B"\nsymbol memo; -> Other')).toEqual({
            mapText: '\n', selectors: [], errors: [formatError(0), formatError(1)],
        });
    });
});
