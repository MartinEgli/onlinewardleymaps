import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ComponentSelectionProvider} from '../../components/ComponentSelectionContext';
import {EditingProvider} from '../../components/EditingContext';
import {FeatureSwitchesProvider} from '../../components/FeatureSwitchesContext';
import {ComponentLinkHighlightProvider} from '../../components/contexts/ComponentLinkHighlightContext';
import {ComponentRenderer} from '../../components/map/renderers/ComponentRenderer';
import {Plain} from '../../constants/mapstyles';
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
const parse = (source: string) => new UnifiedConverter(switches).parse(source);
const base = 'component Foo [0.7,0.2] (build, market)\n';
const labelFirst = base + 'evolve Foo 0.8 label [10,-20] (outsource)';
const sourcingFirst = base + 'evolve Foo 0.8 (outsource) label [10,-20]';
const omitted = base + 'evolve Foo 0.8 label [10,-20]';
const unrelated = base + 'evolve Foo 0.8 (ecosystem) label [10,-20]';
const outsourced = {buy: false, build: false, outsource: true};
const built = {buy: false, build: true, outsource: false};
const method = (d: {buy?: boolean; build?: boolean; outsource?: boolean} | undefined) => ({
    buy: Boolean(d?.buy), build: Boolean(d?.build), outsource: Boolean(d?.outsource),
});

describe('issue #9 v1.1 legacy suffix ordering', () => {
    test.each([labelFirst, sourcingFirst])('both modifier orders retain the parent-valid parser and reference contract: %s', source => {
        const map = parse(source);
        expect(map.errors).toEqual([]);
        expect(map.components[0]).toMatchObject({name: 'Foo', maturity: 0.2, visibility: 0.7, line: 1});
        expect(map.evolved).toEqual([expect.objectContaining({name: 'Foo', maturity: 0.8, label: {x: 10, y: -20}, line: 2})]);
        expect(method(map.evolved[0].decorators)).toEqual(outsourced);
        expect(new MapElements(map).getEvolvedComponents()).toHaveLength(1);
    });

    test.each([labelFirst, sourcingFirst])('explicit future sourcing overrides only the current sourcing flags: %s', source => {
        const map = parse(source);
        const before = JSON.stringify(map);
        const elements = new MapElements(map);
        const current = elements.getEvolvingComponents();
        const future = elements.getEvolvedComponents();
        expect(current).toHaveLength(1);
        expect(future).toHaveLength(1);
        expect(method(current[0].decorators)).toEqual(built);
        expect(current[0].decorators.market).toBe(true);
        expect(method(future[0].decorators)).toEqual(outsourced);
        expect(future[0].decorators.market).toBe(true);
        expect(future[0]).toMatchObject({maturity: 0.8, label: {x: 10, y: -20}});
        expect(JSON.stringify(map)).toBe(before);
    });

    test.each([omitted, unrelated])('omitted future sourcing inherits existing build and market: %s', source => {
        const map = parse(source);
        expect(map.errors).toEqual([]);
        const future = new MapElements(map).getEvolvedComponents();
        expect(future).toHaveLength(1);
        expect(method(future[0].decorators)).toEqual(built);
        expect(future[0].decorators.market).toBe(true);
    });

    test.each([labelFirst, sourcingFirst])('SVG renders one future outsource marker in both modifier orders: %s', source => {
        const map = parse(source);
        const elements = new MapElements(map);
        const currentId = map.components[0].id;
        const markup = renderToStaticMarkup(
            <FeatureSwitchesProvider value={switches}>
                <ComponentSelectionProvider>
                    <ComponentLinkHighlightProvider>
                        <EditingProvider>
                            <svg>
                                <ComponentRenderer mapElements={elements} mapDimensions={{width: 1000, height: 700}}
                                    mapStyleDefs={Plain} mapText={source} mutateMapText={jest.fn()} scaleFactor={1}
                                    setHighlightLine={jest.fn()} clicked={jest.fn()} enableAccelerators={false} mapAccelerators={[]} />
                            </svg>
                        </EditingProvider>
                    </ComponentLinkHighlightProvider>
                </ComponentSelectionProvider>
            </FeatureSwitchesProvider>,
        );
        const svg = new DOMParser().parseFromString(markup, 'image/svg+xml');
        expect(svg.getElementsByTagName('parsererror')).toHaveLength(0);
        expect(Plain.methods.build.fill).not.toEqual(Plain.methods.outsource.fill);
        const selector = `[id="method_${currentId}_evolved"]`;
        expect(svg.querySelectorAll(selector)).toHaveLength(1);
        expect(svg.querySelector(selector + ' circle')?.getAttribute('fill')).toEqual(Plain.methods.outsource.fill);
    });
});