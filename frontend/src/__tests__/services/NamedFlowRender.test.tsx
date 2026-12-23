import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Plain, Presentation} from '../../constants/mapstyles';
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

import * as mapProcessing from '../../utils/mapProcessing';
import {LinkDeleter} from '../../services/LinkDeleter';
import {MapComponentDeleter} from '../../services/MapComponentDeleter';
import {MapElements} from '../../processing/MapElements';
import {findEvolvedComponentInfo} from '../../utils/evolvedComponentUtils';
import {updateLinkContextText} from '../../utils/linkTextUpdate';

const flags = {...featureSwitches, showMapToolbar: false, showToggleFullscreen: false, showMiniMap: false};
const dims = {width: 800, height: 600};
const noop = () => {};
const parser = new UnifiedConverter(flags);
function renderMap(mapText: string, theme: MapTheme, unknownLine = false) {
    const map = parser.parse(mapText);
    expect(map.errors).toEqual([]);
    if (unknownLine) map.links[0].line = undefined;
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
                                launchUrl={noop} showLinkedEvolved={false} mapAnnotationsPresentation={map.presentation.annotations}/>
                        </ContextMenuProvider>
                    </UndoRedoProvider>
                </ComponentSelectionProvider>
            </EditingProvider>
        </FeatureSwitchesProvider>,
    );
    expect(JSON.stringify(map)).toBe(snapshot);
    return {map, document: new DOMParser().parseFromString(markup, 'text/html')};
}

describe('named flow parser-to-render round trip (#52, #37)', () => {
    beforeEach(() => jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null));
    afterEach(() => jest.restoreAllMocks());

    it('keeps unknown source identity distinct from physical line zero through the canvas', () => {
        const spy = jest.spyOn(mapProcessing, 'processLinks');
        renderMap('component A [0.8,0.2]\ncomponent B [0.4,0.7]\nA->B', Plain, true);
        expect(spy.mock.calls[0][0][0]).toMatchObject({line: -1});
    });

    it.each([Plain, Presentation])('preserves only the declared flows and exact selected source in $className', theme => {
        const lines = [
            'title Synthetic dependency review',
            'component Sender [0.8,0.2]',
            '/* an unrelated',
            'comment */',
            'component Receiver [0.4,0.7]',
            'Sender->Receiver; ordinary',
            "Sender+'Orders'>Receiver; first",
            "Sender+'Orders'>Receiver; selected duplicate",
        ];
        const source = lines.join('\r\n');
        const initial = renderMap(source, theme);
        expect(initial.map.links).toHaveLength(3);
        const flows = initial.map.links.filter(link => link.flowValue === 'Orders');
        expect(flows.map(link => [link.line, link.context, link.future, link.past])).toEqual([
            [6, 'first', true, false], [7, 'selected duplicate', true, false],
        ]);
        // Human-facing physical line numbers remain line + 1; editor indices are zero-based.
        expect(flows.map(link => (link.line ?? -1) + 1)).toEqual([7, 8]);
        expect(initial.document.querySelectorAll('[id^="modern_link_"]')).toHaveLength(3);
        expect([...initial.document.querySelectorAll('[id^="flow_text_symbol_"]')].map(node => node.textContent)).toEqual(['Orders', 'Orders']);
        const selected = flows[1];
        const changed = new LinkDeleter().deleteLink(source, {...selected, line: selected.line ?? -1});
        expect(changed).toBe(lines.slice(0, -1).join('\r\n'));
        const final = renderMap(changed, theme);
        expect(final.map.components).toEqual(initial.map.components);
        expect(final.map.links).toEqual(initial.map.links.slice(0, -1));
        expect(final.document.querySelectorAll('[id^="modern_link_"]')).toHaveLength(2);
        expect([...final.document.querySelectorAll('[id^="flow_text_symbol_"]')].map(node => node.textContent)).toEqual(['Orders']);
    });
});

describe('lossless source mutation from parser to SVG', () => {
    beforeEach(() => jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null));
    afterEach(() => jest.restoreAllMocks());

    it.each([Plain, Presentation])('keeps comments and unrelated semantics across link edit, link delete and evolution delete in $className', theme => {
        const lines = [
            '/* header one */ title Synthetic source review /* header two */',
            'component A [0.8,0.2]',
            '/* ignored',
            "A+'Hidden'>B",
            '*/component B [0.4,0.7]',
            'component "Literal // /* text */" [0.3,0.8]',
            'url Reference [https://example.invalid/a/*/b?q=//] // preserve URL',
            'A->B; ordinary',
            "A+'Orders'>B; first",
            "A+'Orders'>B; selected // retain link note",
            'evolve A->Alpha 0.6',
            '/* preserve evolution prefix */ evolve B /* middle */->Beta 0.9 /* suffix */',
        ];
        const source = lines.join('\r\n');
        const initial = renderMap(source, theme);
        const initialLinks = initial.map.links;
        expect(initialLinks.map(link => link.line)).toEqual([7, 8, 9]);
        expect(initial.map.urls).toEqual([expect.objectContaining({url: 'https://example.invalid/a/*/b?q=//'})]);
        expect(initial.map.components.map(c => c.name)).toContain('Literal // /* text */');
        expect(initial.map.evolved).toHaveLength(2);
        const edited = updateLinkContextText(source, initialLinks[2], 'reviewed');
        expect(edited.result.success).toBe(true);
        const expectedEdit = [...lines];
        expectedEdit[9] = "A+'Orders'>B; reviewed // retain link note";
        expect(edited.mapText).toBe(expectedEdit.join('\r\n'));
        const editedMap = renderMap(edited.mapText, theme);
        expect(editedMap.map.links).toEqual([initialLinks[0], initialLinks[1], {...initialLinks[2], context: 'reviewed'}]);
        const deletedLink = new LinkDeleter().deleteLink(edited.mapText, editedMap.map.links[2]);
        const expectedDelete = [...expectedEdit];
        expectedDelete[9] = '// retain link note';
        expect(deletedLink).toBe(expectedDelete.join('\r\n'));
        const linkDeletedMap = renderMap(deletedLink, theme);
        const selectedEvolution = new MapElements(linkDeletedMap.map).getEvolvedComponents().find(c => c.name === 'B');
        expect(selectedEvolution).toBeDefined();
        const info = findEvolvedComponentInfo(deletedLink, String(selectedEvolution?.id));
        expect(info).toEqual({found: true, sourceName: 'B', evolvedName: 'Beta'});
        const finalSource = new MapComponentDeleter().deleteEvolvedComponent(deletedLink, info.evolvedName).updatedMapText;
        expectedDelete[11] = '/* preserve evolution prefix */  /* middle */ /* suffix */';
        expect(finalSource).toBe(expectedDelete.join('\r\n'));
        const final = renderMap(finalSource, theme);
        expect(final.map.components).toEqual(initial.map.components);
        expect(final.map.urls).toEqual(initial.map.urls);
        expect(final.map.links).toEqual(initialLinks.slice(0, 2));
        expect(final.map.evolved).toEqual(initial.map.evolved.filter(e => e.name !== 'B'));
        expect(final.document.querySelectorAll('[id^="modern_link_"]')).toHaveLength(2);
        expect([...final.document.querySelectorAll('[id^="flow_text_symbol_"]')].map(node => node.textContent)).toEqual(['Orders']);
        expect(final.document.querySelector('svg')).not.toBeNull();
    });
});
