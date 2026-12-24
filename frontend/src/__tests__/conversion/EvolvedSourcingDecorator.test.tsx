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
const method = (decorators: {buy?: boolean; build?: boolean; outsource?: boolean} | undefined) => ({
    buy: Boolean(decorators?.buy), build: Boolean(decorators?.build), outsource: Boolean(decorators?.outsource),
});
const outsourced = {buy: false, build: false, outsource: true};
const built = {buy: false, build: true, outsource: false};
const plain = {buy: false, build: false, outsource: false};

const sourceFor = (name: string, suffix = ' (outsource)', newline = '\n') => [
    'component ' + name + ' [0.7,0.2] (build)',
    'component Customer [0.9,0.1]',
    'Customer->' + name,
    '// source line retained',
    'evolve ' + name + ' 0.8' + suffix + ' label [10,-20]',
].join(newline);

describe('issue #9 future sourcing decorators', () => {
    test.each(['C&C (abc)', '"C&C (abc)"', 'Foo'])('retains explicit future sourcing token after name %s', name => {
        const map = parse(sourceFor(name));
        expect(map.evolved).toHaveLength(1);
        expect(method(map.evolved[0].decorators)).toEqual(outsourced);
    });

    test.each(['C&C (abc)', '"C&C (abc)"', 'Foo'])('preserves name, maturity, offsets, link, and source lines for %s', name => {
        const map = parse(sourceFor(name, ' (outsource)', '\r\n'));
        const literal = name.replace(/^"|"$/g, '');
        expect(map.errors).toEqual([]);
        expect(map.components.find(c => c.name === literal)).toMatchObject({maturity: 0.2, visibility: 0.7, line: 1});
        expect(map.evolved).toEqual([expect.objectContaining({name: literal, maturity: 0.8, label: {x: 10, y: -20}, line: 5})]);
        expect(map.links).toEqual([expect.objectContaining({start: 'Customer', end: literal})]);
    });

    test.each(['Buying (buy)', '"Buying (buy)"'])('does not interpret literal parentheses in a component name %s', name => {
        const map = parse(['component ' + name + ' [0.7,0.2]', 'evolve ' + name + ' 0.8'].join('\n'));
        expect(map.errors).toEqual([]);
        expect(method(map.components[0].decorators)).toEqual(plain);
        expect(method(map.evolved[0].decorators)).toEqual(plain);
    });

    test('simple-name projection respects an explicit future method instead of inheriting build', () => {
        const map = parse(sourceFor('Foo'));
        expect(method(map.evolved[0].decorators)).toEqual(outsourced); // isolate projection from broken name parsing
        const before = JSON.stringify(map);
        const elements = new MapElements(map);
        expect(method(elements.getEvolvingComponents()[0].decorators)).toEqual(built);
        const future = elements.getEvolvedComponents();
        expect(future).toHaveLength(1);
        expect(method(future[0].decorators)).toEqual(outsourced);
        expect(JSON.stringify(map)).toBe(before);
    });

    test('omitted future sourcing inherits current method', () => {
        const map = parse(sourceFor('Foo', ''));
        expect(map.errors).toEqual([]);
        const elements = new MapElements(map);
        expect(method(elements.getEvolvingComponents()[0].decorators)).toEqual(built);
        expect(method(elements.getEvolvedComponents()[0].decorators)).toEqual(built);
    });

    test.each(['C&C (abc)', 'Foo'])('static SVG renders the actual future outsource symbol for %s', name => {
        const source = sourceFor(name);
        const map = parse(source);
        const elements = new MapElements(map);
        const start = map.components.find(c => c.name === name)!;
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
        const selector = `[id="method_${start.id}_evolved"]`;
        expect(svg.querySelectorAll(selector)).toHaveLength(1);
        expect(svg.querySelector(selector + ' circle')?.getAttribute('fill')).toEqual(Plain.methods.outsource.fill);
    });
});