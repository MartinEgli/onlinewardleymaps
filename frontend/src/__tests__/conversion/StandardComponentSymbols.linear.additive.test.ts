import {extractComponentSymbols} from '../../presentation/componentSymbols';

describe('standard symbol extraction: legacy masking and line terminators', () => {
    it('preserves an ordinary historical dependency with an unmatched quote', () => {
        const line = 'symbol memo "draft -> Other';
        expect(extractComponentSymbols(line)).toEqual({
            mapText: line, selectors: [], errors: [],
        });
    });

    it('masks a complete quoted native name containing a semicolon before an external operator', () => {
        const line = 'symbol "Notes; Archive" -> Other';
        expect(extractComponentSymbols(line)).toEqual({
            mapText: line, selectors: [], errors: [],
        });
    });

    it('keeps an interior unicode line separator in the selector tail a format error', () => {
        const line = 'symbol component "Notes" data\u2028extra';
        expect(extractComponentSymbols(line)).toEqual({
            mapText: '', selectors: [], errors: [{
                line: 0,
                name: 'Invalid symbol directive on source line 1: use symbol component "name" data|knowledge',
            }],
        });
    });
});
