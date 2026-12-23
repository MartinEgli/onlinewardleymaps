import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {IProvideFeatureSwitches} from '../../types/base';

const parse = (source: string) => new UnifiedConverter({enableNewPipelines: false} as IProvideFeatureSwitches).parse(source);

describe('removed y-axis syntax (issue #40)', () => {
    test('reports the legacy directive and never creates a fake dependency', () => {
        const map = parse('title Legacy map\n  y-axis My Label->Min->Max\ncomponent A [0.7,0.3]\ncomponent B [0.4,0.6]\nA->B');
        expect(map.errors).toEqual([{line: 2, name: 'Unsupported legacy y-axis directive; use valuechain --hide or omit it'}]);
        expect(map.links).toHaveLength(1);
        expect(map.links[0]).toMatchObject({start: 'A', end: 'B'});
    });

    test('comments, supported axis options and legitimate quoted component links remain valid', () => {
        const map = parse('//y-axis Value Chain->Invisible->Visible\nvaluechain --hide\nevolution First->Second->Third->Fourth\ncomponent "y-axis Service" [0.7,0.3]\ncomponent B [0.4,0.6]\n"y-axis Service"->B');
        expect(map.errors).toEqual([]);
        expect(map.showValueChainAxis).toBe(false);
        expect(map.evolution.map(stage => stage.line1)).toEqual(['First', 'Second', 'Third', 'Fourth']);
        expect(map.links).toHaveLength(1);
        expect(map.links[0]).toMatchObject({start: 'y-axis Service', end: 'B'});
    });

    test.each(['y-axis', 'y-axis\tName->Min->Max'])('rejects removed directive %s with a specific message', source => {
        const map = parse(source);
        expect(map.links).toEqual([]);
        expect(map.errors).toEqual([{line: 1, name: 'Unsupported legacy y-axis directive; use valuechain --hide or omit it'}]);
    });

    test('does not confuse similarly prefixed ordinary components with the removed command', () => {
        const map = parse('component y-axis-service [0.7,0.3]\ncomponent B [0.4,0.6]\ny-axis-service->B');
        expect(map.errors).toEqual([]);
        expect(map.links).toHaveLength(1);
        expect(map.links[0]).toMatchObject({start: 'y-axis-service', end: 'B'});
    });
});
