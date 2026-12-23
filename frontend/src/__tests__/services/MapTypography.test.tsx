import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Plain, Presentation, withTypography} from '../../constants/mapstyles';
import {MapGrid} from '../../components/map/foundation/MapGrid';
import ComponentTextSymbol from '../../components/symbols/ComponentTextSymbol';

describe('map typography settings (issue #3)', () => {
    test('no options preserves the original theme object and styling', () => {
        expect(withTypography(Plain, {})).toBe(Plain);
        expect(withTypography(Presentation, {})).toBe(Presentation);
    });

    test('validated typography preserves colours and geometry, and does not mutate defaults', () => {
        const result = withTypography(Presentation, {fontFamily: 'Aptos', fontSize: 18, fontWeight: '600'});
        expect(result.fontFamily).toBe('Aptos, Arial, sans-serif');
        expect(result.component.fontSize).toBe('18px');
        expect(result.component.fontWeight).toBe('600');
        expect(result.component.radius).toBe(Presentation.component.radius);
        expect(result.component.fill).toBe(Presentation.component.fill);
        expect(result.note.fontSize).toBe('18px');
        expect(result.note.fontWeight).toBe('600');
        expect(Presentation.component.fontSize).toBe('14px');
        expect(Presentation.fontFamily).toBe('Segoe UI, Arial, sans-serif');
    });

    test.each([
        {fontFamily: 'url(https://example.invalid/font)'},
        {fontFamily: 'Arial; color:red'},
        {fontFamily: ''},
        {fontSize: 0},
        {fontSize: 100},
        {fontSize: 12.5},
        {fontWeight: '999'},
        {fontWeight: 'url(fake)'},
    ])('rejects unsupported or unsafe options %j', options => {
        expect(() => withTypography(Plain, options)).toThrow(/Invalid typography/);
    });

    test('real SVG text and axis attributes carry custom typography without changing their position', () => {
        const theme = withTypography(Presentation, {fontFamily: 'Aptos', fontSize: 18, fontWeight: '600'});
        const svg = renderToStaticMarkup(
            <svg fontFamily={theme.fontFamily}>
                <MapGrid mapDimensions={{width: 800, height: 600}} mapStyleDefs={theme}
                    evolutionOffsets={{custom: 5, product: 10, commodity: 15}}
                    showValueChainAxis={true} showEvolutionSeparators={true} />
                <ComponentTextSymbol id="text" x="12" y="34" text="Checkout" textTheme={theme.component}/>
            </svg>,
        );
        expect(svg).toContain('font-family="Aptos, Arial, sans-serif"');
        expect(svg).toMatch(/id="valueChain"[^>]+font-size="18px"/);
        expect(svg).toMatch(/id="text"[^>]+font-weight="600"[^>]+font-size="18px"/);
        expect(svg).toMatch(/id="text"[^>]+x="12" y="34"/);
        expect(svg).toContain('Checkout');
    });
});
