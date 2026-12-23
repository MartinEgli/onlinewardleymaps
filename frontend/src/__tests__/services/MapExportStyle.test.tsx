import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Plain, Presentation, Dark, withExportStyle} from '../../constants/mapstyles';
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

const mapText = ['title Export test', 'component A [0.9,0.2]', 'component B [0.6,0.6]', 'A->B',
    'paint component "A" stroke #abcdef', 'paint link "A" "B" stroke #123456'].join('\n');
const flags = {...featureSwitches, showMapToolbar: false, showToggleFullscreen: false, showMiniMap: false};
const dims = {width: 800, height: 600};
const noop = () => {};

function renderMap(theme: MapTheme) {
    const map = new UnifiedConverter(flags).parse(mapText);
    expect(map.errors).toEqual([]);
    const snapshot = JSON.stringify(map);
    const markup = renderToStaticMarkup(
        <FeatureSwitchesProvider value={flags}>
            <EditingProvider>
                <ComponentSelectionProvider>
                <UndoRedoProvider mapText={mapText} mutateMapText={noop}>
                <ContextMenuProvider mapText={mapText} wardleyMap={map}>
                <UnifiedMapCanvas wardleyMap={map} mapDimensions={dims} mapCanvasDimensions={dims}
                    mapStyleDefs={theme} mapEvolutionStates={EvolutionStages} evolutionOffsets={EvoOffsets}
                    mapText={mapText} mutateMapText={noop} setHighlightLine={noop} setNewComponentContext={noop}
                    launchUrl={noop} showLinkedEvolved={true} mapAnnotationsPresentation={map.presentation.annotations}/>
            </ContextMenuProvider>
                </UndoRedoProvider>
                </ComponentSelectionProvider>
            </EditingProvider>
        </FeatureSwitchesProvider>,
    );
    expect(JSON.stringify(map.links)).toBe(JSON.stringify(JSON.parse(snapshot).links));
    expect(map.components.map(component => [component.name, component.maturity, component.visibility]))
        .toEqual([['A', 0.2, 0.9], ['B', 0.6, 0.6]]);
    return new DOMParser().parseFromString(markup, 'text/html');
}

describe('theme export settings (#96)', () => {
    beforeEach(() => jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null));
    afterEach(() => jest.restoreAllMocks());

    test('omitted options preserve original theme identity and background', () => {
        for (const theme of [Plain, Presentation, Dark]) expect(withExportStyle(theme, {})).toBe(theme);
        expect(renderMap(Presentation).querySelector('#fillArea')?.getAttribute('fill')).toBe('#f7f9fc');
        expect(renderMap(Presentation).querySelector('#exportBackground')).toBeNull();
    });

    test('theme override is immutable and preserves specialized strokes and semantic styles', () => {
        const original = JSON.stringify(Presentation);
        const theme = withExportStyle(Presentation, {background: '#abc', backgroundOpacity: 0.4, stroke: '#445566', strokeWidth: 2.5});
        expect(JSON.stringify(Presentation)).toBe(original);
        expect(theme.exportBackground).toEqual({fill: '#abc', opacity: 0.4});
        expect(theme.stroke).toBe('#445566');
        expect(theme.strokeWidth).toBe(2.5);
        expect(theme.component.stroke).toBe('#445566');
        expect(theme.link?.stroke).toBe('#445566');
        expect(theme.component.strokeWidth).toBe(2.5);
        expect(theme.link?.strokeWidth).toBe(2.5);
        expect(theme.link?.evolvedStroke).toBe(Presentation.link?.evolvedStroke);
        expect(theme.link?.flow).toBe(Presentation.link?.flow);
        expect(theme.component.evolved).toBe(Presentation.component.evolved);
        expect(theme.attitudes).toBe(Presentation.attitudes);
    });

    test.each([0, 0.35, 1])('actual viewer SVG draws exactly one custom background fill (opacity %s)', opacity => {
        const theme = withExportStyle(Presentation, {background: '#abc', backgroundOpacity: opacity, stroke: '#445566', strokeWidth: 2.5});
        const document = renderMap(theme);
        const background = document.querySelector('#exportBackground');
        expect(background?.getAttribute('fill')).toBe('#abc');
        expect(background?.getAttribute('fill-opacity')).toBe(String(opacity));
        expect(background?.getAttribute('x')).toBe('-35');
        expect(background?.getAttribute('width')).toBe('905');
        expect(document.querySelector('#fillArea')?.getAttribute('fill')).toBe('none');
        expect(document.querySelectorAll('rect[fill="#abc"]')).toHaveLength(1);
        expect(document.querySelectorAll('rect[fill="#f7f9fc"]')).toHaveLength(0);
        expect(document.querySelectorAll('rect[fill="white"]')).toHaveLength(0);
        expect(document.querySelectorAll('circle[stroke="#445566"][stroke-width="2.5"]').length).toBeGreaterThan(0);
        expect(document.querySelectorAll('line[stroke="#445566"][stroke-width="2.5"]').length).toBeGreaterThan(0);
        expect(document.querySelectorAll('[stroke="#abcdef"]').length).toBeGreaterThan(0);
        expect(document.querySelectorAll('[stroke="#123456"]').length).toBeGreaterThan(0);
    });

    test('transparent normalizes to none; opacity-only uses base solid theme fill', () => {
        expect(withExportStyle(Plain, {background: 'transparent'}).exportBackground).toEqual({fill: 'none', opacity: 1});
        expect(withExportStyle(Dark, {backgroundOpacity: 0}).exportBackground).toEqual({fill: '#353347', opacity: 0});
    });

    test.each([
        {background: 'url(https://example.invalid/image)'}, {background: 'red;opacity:0'},
        {backgroundOpacity: -0.1}, {backgroundOpacity: 1.1}, {backgroundOpacity: NaN},
        {stroke: 'transparent'}, {stroke: '#badhex'}, {strokeWidth: 0}, {strokeWidth: 8.1}, {strokeWidth: Infinity},
    ])('rejects unsafe or out-of-range settings %j', options => {
        expect(() => withExportStyle(Plain, options)).toThrow(/Invalid export style/);
    });
});
