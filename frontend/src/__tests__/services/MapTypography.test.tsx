import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Plain, Presentation, withTypography} from '../../constants/mapstyles';
import {MapGrid} from '../../components/map/foundation/MapGrid';
import ComponentTextSymbol from '../../components/symbols/ComponentTextSymbol';
import {EvoOffsets, EvolutionStages} from '../../constants/defaults';
import {featureSwitches} from '../../constants/featureswitches';
import {FeatureSwitchesProvider} from '../../components/FeatureSwitchesContext';
import {EditingProvider} from '../../components/EditingContext';
import {ComponentSelectionProvider} from '../../components/ComponentSelectionContext';
import {ContextMenuProvider} from '../../components/map/ContextMenuProvider';
import {UndoRedoProvider} from '../../components/UndoRedoProvider';
import UnifiedMapCanvas from '../../components/map/UnifiedMapCanvas';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import type {MapTheme} from '../../types/map/styles';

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

// Render through the real pan/zoom viewer: it does not retain every attribute of its input SVG.
describe('standalone viewer typography inheritance (issue #3)', () => {
    const mapText = 'title Font sample\ncomponent A [0.9,0.2]\ncomponent B [0.6,0.6]\nA->B';
    const flags = {...featureSwitches, showMapToolbar:false, showToggleFullscreen:false, showMiniMap:false};
    const dimensions = {width:800,height:600};
    const noop = () => {};
    const renderViewer = (theme:MapTheme) => {
        const map = new UnifiedConverter(flags).parse(mapText);
        expect(map.errors).toEqual([]);
        const markup=renderToStaticMarkup(
            <FeatureSwitchesProvider value={flags}>
                <EditingProvider><ComponentSelectionProvider>
                    <UndoRedoProvider mapText={mapText} mutateMapText={noop}>
                        <ContextMenuProvider mapText={mapText} wardleyMap={map}>
                            <UnifiedMapCanvas wardleyMap={map} mapDimensions={dimensions} mapCanvasDimensions={dimensions}
                                mapStyleDefs={theme} mapEvolutionStates={EvolutionStages} evolutionOffsets={EvoOffsets}
                                mapText={mapText} mutateMapText={noop} setHighlightLine={noop} setNewComponentContext={noop}
                                launchUrl={noop} showLinkedEvolved={true} mapAnnotationsPresentation={map.presentation.annotations}/>
                        </ContextMenuProvider>
                    </UndoRedoProvider>
                </ComponentSelectionProvider></EditingProvider>
            </FeatureSwitchesProvider>,
        );
        return new DOMParser().parseFromString(markup,'text/html');
    };
    beforeEach(()=>jest.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null));
    afterEach(()=>jest.restoreAllMocks());
    test('font family survives actual viewer SVG and applies to node text and title',()=>{
        const theme=withTypography(Presentation,{fontFamily:'Courier New',fontSize:18,fontWeight:'600'});
        const doc=renderViewer(theme);
        expect(doc.querySelector('#mapContent')?.getAttribute('font-family')).toBe('Courier New, Arial, sans-serif');
        expect(doc.querySelector('#mapTitle')?.getAttribute('font-family')).toBe('Courier New, Arial, sans-serif');
        expect(doc.querySelector('#mapContent text.label')?.getAttribute('font-size')).toBe('18px');
        expect(doc.querySelector('#mapContent text.label')?.getAttribute('font-weight')).toBe('600');
    });
    test('default map does not acquire a new font group attribute or title style',()=>{
        const doc=renderViewer(Plain);
        expect(doc.querySelector('#mapContent')?.hasAttribute('font-family')).toBe(false);
        expect(doc.querySelector('#mapTitle')?.getAttribute('font-family')).toBe('"Helvetica Neue",Helvetica,Arial,sans-serif');
    });
});