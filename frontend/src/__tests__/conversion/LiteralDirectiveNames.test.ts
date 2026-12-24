import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {MapElements} from '../../processing/MapElements';
import type {IProvideFeatureSwitches} from '../../types/base';

const parse = (source: string) => new UnifiedConverter({enableNewPipelines: true} as IProvideFeatureSwitches).parse(source);
const names = [
    ['we evolve rapidly', 'we evolve rapidly'],
    ['"we evolve rapidly"', 'we evolve rapidly'],
] as const;

describe('issue #11 literal directive-like component names', () => {
    test.each(names)('literal evolve text is not inline evolution: %s', (syntax, name) => {
        const map = parse('component ' + syntax + ' [0.8,0.2]');
        expect(map.errors).toEqual([]);
        expect(map.components).toHaveLength(1);
        expect(map.components[0]).toMatchObject({name, line: 1, visibility: 0.8, maturity: 0.2, evolving: false, evolved: false});
        expect(map.evolved).toEqual([]);
    });

    test.each(names)('literal evolve text remains a normal projected element: %s', (syntax, name) => {
        const map = parse('component ' + syntax + ' [0.8,0.2]');
        const elements = new MapElements(map);
        expect(elements.getMergedComponents()).toEqual([expect.objectContaining({name, line: 1, maturity: 0.2})]);
        expect(elements.getEvolvingComponents()).toEqual([]);
        expect(elements.getEvolvedComponents()).toEqual([]);
    });

    test.each([
        ['inertia Service', 'inertia Service'],
        ['"inertia Service"', 'inertia Service'],
        ['preinertia', 'preinertia'],
    ])('literal inertia text is not an inertia marker: %s', (syntax, name) => {
        const map = parse('component ' + syntax + ' [0.8,0.2]');
        expect(map.errors).toEqual([]);
        expect(map.components).toEqual([expect.objectContaining({name, line: 1, visibility: 0.8, maturity: 0.2, inertia: false})]);
        const elements = new MapElements(map);
        expect(elements.getInertiaComponents()).toEqual([]);
        expect(elements.getMergedComponents()).toEqual([expect.objectContaining({name, inertia: false})]);
    });

    test('explicit standalone evolution remains functional', () => {
        const map = parse('component Plain Service [0.8,0.2]\nevolve Plain Service 0.8');
        expect(map.errors).toEqual([]);
        expect(map.evolved).toEqual([expect.objectContaining({name: 'Plain Service', maturity: 0.8, line: 2})]);
        const elements = new MapElements(map);
        expect(elements.getEvolvingComponents()).toEqual([expect.objectContaining({name: 'Plain Service', maturity: 0.2, evolveMaturity: 0.8})]);
        expect(elements.getEvolvedComponents()).toEqual([expect.objectContaining({name: 'Plain Service', maturity: 0.8})]);
    });

    test.each(['inertia', '(inertia)'])('explicit inertia suffix remains functional: %s', suffix => {
        const map = parse('component Plain Service [0.8,0.2] ' + suffix);
        expect(map.errors).toEqual([]);
        expect(map.components).toEqual([expect.objectContaining({name: 'Plain Service', line: 1, inertia: true})]);
        expect(new MapElements(map).getInertiaComponents()).toEqual([expect.objectContaining({name: 'Plain Service', inertia: true})]);
    });

    test('ordinary quoted component is a positive literal control', () => {
        const map = parse('component "Plain Service" [0.8,0.2]');
        expect(map.errors).toEqual([]);
        expect(map.components).toEqual([expect.objectContaining({name: 'Plain Service', line: 1, inertia: false, evolving: false})]);
        expect(new MapElements(map).getMergedComponents()).toEqual([expect.objectContaining({name: 'Plain Service', maturity: 0.2})]);
    });
});
