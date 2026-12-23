import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {IProvideFeatureSwitches} from '../../types/base';

test('legacy y-axis diagnostic refers to the original physical line after a multiline comment (#40)', () => {
    const source = 'title Example\n/*\nignored text\n*/\ny-axis Value Chain->Min->Max\ncomponent A [0.7,0.3]\ncomponent B [0.4,0.6]\nA->B';
    const map = new UnifiedConverter({enableNewPipelines: false} as IProvideFeatureSwitches).parse(source);
    expect(map.errors).toEqual([{line: 5, name: 'Unsupported legacy y-axis directive; use valuechain --hide or omit it'}]);
    expect(map.links).toHaveLength(1);
    expect(map.links[0]).toMatchObject({start: 'A', end: 'B'});
});
