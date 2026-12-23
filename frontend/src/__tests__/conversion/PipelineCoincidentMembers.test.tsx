import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ComponentSelectionProvider} from '../../components/ComponentSelectionContext';
import {EditingProvider} from '../../components/EditingContext';
import {FeatureSwitchesProvider} from '../../components/FeatureSwitchesContext';
import {ComponentLinkHighlightProvider} from '../../components/contexts/ComponentLinkHighlightContext';
import MapPipelines from '../../components/map/MapPipelines';
import {Plain, Presentation} from '../../constants/mapstyles';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {MapElements} from '../../processing/MapElements';
import {IProvideFeatureSwitches} from '../../types/base';

jest.mock('../../components/map/ContextMenuProvider', () => ({
    useContextMenu: () => ({showContextMenu: jest.fn(), hideContextMenu: jest.fn()}),
}));
jest.mock('../../hooks/useI18n', () => ({
    useI18n: () => ({t: (key: string) => key, originalT: (key: string) => key}),
}));

const switches = {enableNewPipelines: true} as IProvideFeatureSwitches;
const themes = [Plain, Presentation];
const cases = [
    {maturities: [0.4], width: 30},
    {maturities: [0.4, 0.4], width: 30},
    {maturities: [0.4, 0.7], width: 330},
    {maturities: [0], width: 30},
    {maturities: [1], width: 30},
];

describe('Pipeline minimum visual width', () => {
    test.each(themes.flatMap(theme => cases.map(fixture => ({...fixture, theme}))))(
        'renders a padded box and all declared members without moving their coordinates',
        ({maturities, width, theme}) => {
            const source = [
                'component Platform [0.8,0.5]',
                'pipeline Platform [0.2,0.8]',
                '{',
                ...maturities.map((maturity, i) => `component Member${i} [${maturity}] label [9,${16 + i * 18}]`),
                '}',
            ].join('\n');
            const map = new UnifiedConverter(switches).parse(source);
            expect(map.errors).toEqual([]);
            const pipeline = map.pipelines[0];
            const before = JSON.stringify(map);
            const mutateMapText = jest.fn();
            const markup = renderToStaticMarkup(
                <FeatureSwitchesProvider value={switches}>
                    <ComponentSelectionProvider>
                        <ComponentLinkHighlightProvider>
                            <EditingProvider>
                                <svg>
                                    <MapPipelines
                                        mapElements={new MapElements(map)}
                                        mapDimensions={{width: 1000, height: 700}}
                                        mapStyleDefs={theme}
                                        mapText={source}
                                        mutateMapText={mutateMapText}
                                        setHighlightLine={jest.fn()}
                                    />
                                </svg>
                            </EditingProvider>
                        </ComponentLinkHighlightProvider>
                    </ComponentSelectionProvider>
                </FeatureSwitchesProvider>,
            );
            const svg = new DOMParser().parseFromString(markup, 'image/svg+xml');
            expect(svg.getElementsByTagName('parsererror')).toHaveLength(0);
            const box = svg.getElementById(`pipeline_v2_box_${pipeline.id}`);
            expect(box).not.toBeNull();
            expect(Number(box?.querySelector('rect')?.getAttribute('width'))).toBeCloseTo(width);
            expect(box?.getAttribute('transform')).toBe(
                `translate(${Math.min(...maturities) * 1000 - 15},${(1 - pipeline.visibility) * 700})`,
            );
            maturities.forEach((maturity, i) => {
                const symbol = svg.getElementById(`modern_movable_pipeline_v2_Member${i}_${i}`);
                expect(symbol?.getAttribute('transform')).toBe(
                    `translate(${maturity * 1000},${(1 - pipeline.visibility) * 700 + 11})`,
                );
                expect(symbol?.querySelectorAll('circle')).toHaveLength(1);
                expect(svg.getElementById(`${pipeline.components[i].id}-text`)?.textContent).toBe(`Member${i}`);
            });
            expect(mutateMapText).not.toHaveBeenCalled();
            expect(JSON.stringify(map)).toBe(before);
        },
    );
});
