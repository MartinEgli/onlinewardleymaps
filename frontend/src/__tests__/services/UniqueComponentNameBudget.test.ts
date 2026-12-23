import {generateUniqueComponentName} from '../../components/map/utils/validation';

describe('bounded unique component name attempts (issue #49)', () => {
    test('a free base name is a valid first and only attempt', () => {
        expect(generateUniqueComponentName('A', [], 1)).toBe('A');
    });

    test('returns the last available numbered candidate within the stated attempt budget', () => {
        expect(generateUniqueComponentName('A', ['A'], 2)).toBe('A 1');
        expect(generateUniqueComponentName('A', ['A', 'A 1'], 3)).toBe('A 2');
        expect(generateUniqueComponentName('A', Array.from({length: 99}, (_, i) => i === 0 ? 'A' : 'A ' + i))).toBe('A 99');
    });

    test('skips occupied numbered candidates without renaming an already free base', () => {
        expect(generateUniqueComponentName('A', ['A 1', 'A 2'], 1)).toBe('A');
        expect(generateUniqueComponentName('A', ['A', 'A 2'], 2)).toBe('A 1');
    });

    test('throws when every candidate is occupied or there is no attempt budget', () => {
        expect(() => generateUniqueComponentName('A', ['A', 'A 1'], 2)).toThrow('Could not generate unique');
        expect(() => generateUniqueComponentName('A', [], 0)).toThrow('Could not generate unique');
    });
});
