import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ComponentSelectionProvider} from '../../components/ComponentSelectionContext';
import {EditingProvider} from '../../components/EditingContext';
import {FeatureSwitchesProvider} from '../../components/FeatureSwitchesContext';
import {ComponentLinkHighlightProvider} from '../../components/contexts/ComponentLinkHighlightContext';
import MapPipelines from '../../components/map/MapPipelines';
import {ComponentRenderer} from '../../components/map/renderers/ComponentRenderer';
import {LinkRenderer} from '../../components/map/renderers/LinkRenderer';
import {Plain, Presentation} from '../../constants/mapstyles';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {MapElements} from '../../processing/MapElements';
import {IProvideFeatureSwitches} from '../../types/base';
import {processLinks} from '../../utils/mapProcessing';

jest.mock('../../components/map/ContextMenuProvider', () => ({
    useContextMenu: () => ({showContextMenu: jest.fn(), hideContextMenu: jest.fn()}),
}));
jest.mock('../../hooks/useI18n', () => ({
    useI18n: () => ({t: (key: string) => key, originalT: (key: string) => key}),
}));

const switches = {enableNewPipelines: true} as IProvideFeatureSwitches;
const parse = (source: string) => new UnifiedConverter(switches).parse(source);
const minimal = [
    'component Platform [0.8,0.5]',
    'pipeline Platform [0.2,0.8]',
    '{',
    '    component Old [0.3] label [9,16]',
    '    component Stable [0.7]',
    '    evolve Old->Future 0.8 label [9,4]',
    '}',
    'component Customer [0.9,0.2]',
    'Customer->Old',
].join('\n');

const upstream = [
    'component Log Query Interfaces [0.8, 0.5] label [-31, -50]',
    'pipeline Log Query Interfaces [0.1,0.1]',
    '{',
    '    component BigQuery [0.45] label [9,16]',
    '    component Datadog Logs [0.67] label [9,16]',
    '    component AWS Athena [0.525, 0.55] label [9,16]',
    '    evolve BigQuery->Datadog Logs 0.67 label [9,4]',
    '}',
].join('\n');

describe('pipeline member evolution projection', () => {
    test.each([
        [minimal, 'Old', 'Future', 0.3, 0.8],
        [upstream, 'BigQuery', 'Datadog Logs', 0.45, 0.67],
    ] as const)(
        'projects one existing pipeline member and exactly one future point without mutating source coordinates',
        (source, name, override, startMaturity, endMaturity) => {
            const map = parse(source);
            expect(map.errors).toEqual([]);
            const before = JSON.stringify(map);
            const elements = new MapElements(map);
            const sourceId = map.pipelines[0].components[0].id;
            const starts = elements.getEvolvingComponents().filter(component => component.id === sourceId);
            const ends = elements.getEvolvedComponents().filter(component => component.id === sourceId + '_evolved');
            expect(starts).toHaveLength(1);
            expect(starts[0]).toMatchObject({
                id: sourceId,
                name,
                label: {x: 9, y: 16},
                maturity: startMaturity,
                visibility: 0.8,
                offsetY: 11,
                evolving: true,
            });
            expect(ends).toHaveLength(1);
            expect(ends[0]).toMatchObject({
                id: sourceId + '_evolved',
                name,
                override,
                label: {x: 9, y: 4},
                maturity: endMaturity,
                visibility: 0.8,
                offsetY: 11,
                evolved: true,
                pipeline: false,
                readOnlyPipelineFuture: true,
            });
            // Original pipeline renderer owns actual member; component renderer owns only the derived future.
            expect(elements.getMergedComponents().filter(component => component.id === sourceId)).toHaveLength(0);
            expect(elements.getMergedComponents().filter(component => component.id === sourceId + '_evolved')).toHaveLength(1);
            expect(elements.getPipelineComponents()).toEqual(map.pipelines);
            expect(JSON.stringify(map)).toBe(before);
        },
    );

    test('preserves the declared dependency to original member, with optional future link available', () => {
        const map = parse(minimal);
        const elements = new MapElements(map);
        const sourceId = map.pipelines[0].components[0].id;
        // Mirror the existing legacy link DTO conversion in UnifiedMapCanvas.
        const links = map.links.map(link => ({
            ...link,
            line: link.line ?? 0,
            flow: link.flow ?? false,
            flowValue: link.flowValue ?? '',
            future: link.future ?? false,
            past: link.past ?? false,
            context: link.context ?? '',
        }));
        const current = processLinks(links, elements, [], false).flatMap(group => group.links);
        const future = processLinks(links, elements, [], true).flatMap(group => group.links);
        expect(current.some(link => String(link.endElement?.id) === String(sourceId))).toBe(true);
        expect(future.some(link => String(link.endElement?.id) === sourceId + '_evolved')).toBe(true);
    });

    test('retains standard top-level evolution and does not double-project a pipeline member with an ambiguous name', () => {
        const map = parse(minimal.replace('component Customer [0.9,0.2]', 'component Old [0.9,0.2]'));
        const elements = new MapElements(map);
        const topLevel = map.components.find(component => component.name === 'Old')!;
        expect(elements.getEvolvedComponents()).toHaveLength(1);
        expect(elements.getEvolvedComponents()[0].readOnlyPipelineFuture).toBeUndefined();
        expect(elements.getEvolvedComponents()[0]).toMatchObject({
            id: topLevel.id + '_evolved',
            evolved: true,
            maturity: 0.8,
            visibility: 0.9,
        });
    });

    test('does not materialize a future for a hidden pipeline or ambiguous member identity', () => {
        const hidden = parse(minimal.replace('component Platform [0.8,0.5]\n', ''));
        expect(hidden.pipelines[0].hidden).toBe(true);
        expect(new MapElements(hidden).getEvolvedComponents()).toEqual([]);

        const duplicate = parse(
            minimal + '\ncomponent Second [0.5,0.5]\npipeline Second [0.2,0.8]\n{\ncomponent Old [0.2]\ncomponent Other [0.7]\n}',
        );
        expect(duplicate.pipelines).toHaveLength(2);
        expect(new MapElements(duplicate).getEvolvedComponents()).toEqual([]);
    });

    test.each([
        [minimal, 'Future', Plain],
        [minimal, 'Future', Presentation],
        [upstream, 'Datadog Logs', Plain],
        [upstream, 'Datadog Logs', Presentation],
    ] as const)('static SVG includes exactly one evolutionary arrow and derived circular node', (source, futureName, theme) => {
        const map = parse(source);
        const mapElements = new MapElements(map);
        const sourceId = map.pipelines[0].components[0].id;
        const mapDimensions = {width: 1000, height: 700};
        const common = {mapElements, mapDimensions, mapStyleDefs: theme, mapText: source, mutateMapText: jest.fn(), scaleFactor: 1};
        const markup = renderToStaticMarkup(
            <FeatureSwitchesProvider value={switches}>
                <ComponentSelectionProvider>
                    <ComponentLinkHighlightProvider>
                        <EditingProvider>
                            <svg>
                                <LinkRenderer
                                    {...common}
                                    links={[]}
                                    mapElementsClicked={[]}
                                    evolutionOffsets={{custom: 0.25, product: 0.5, commodity: 0.75}}
                                />
                                <MapPipelines {...common} setHighlightLine={jest.fn()} />
                                <ComponentRenderer
                                    {...common}
                                    setHighlightLine={jest.fn()}
                                    clicked={jest.fn()}
                                    enableAccelerators={false}
                                    mapAccelerators={[]}
                                />
                            </svg>
                        </EditingProvider>
                    </ComponentLinkHighlightProvider>
                </ComponentSelectionProvider>
            </FeatureSwitchesProvider>,
        );
        const svg = new DOMParser().parseFromString(markup, 'image/svg+xml');
        expect(svg.getElementsByTagName('parsererror')).toHaveLength(0);
        expect(svg.querySelectorAll(`[id="modern_evolving_link_${sourceId}_${sourceId}_evolved"]`)).toHaveLength(1);
        expect(svg.querySelectorAll(`circle[id="element_circle_${sourceId}_evolved"]`)).toHaveLength(1);
        expect(svg.querySelector(`[id="${sourceId}_evolved-text"]`)?.textContent).toBe(futureName);
        expect(svg.querySelector(`[id="${sourceId}_evolved-text"]`)?.getAttribute('fill')).toBe(theme.component.evolvedTextColor);
        const arrow = svg.querySelector(`[id="modern_evolving_link_${sourceId}_${sourceId}_evolved"] line`);
        expect(arrow?.getAttribute('y1')).toBe(arrow?.getAttribute('y2'));
    });
});
