import {featureSwitches} from '../../constants/featureswitches';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {MapElements} from '../../processing/MapElements';
import {MapComponentDeleter} from '../../services/MapComponentDeleter';
import {findEvolvedComponentInfo} from '../../utils/evolvedComponentUtils';

const parse = (text: string) => new UnifiedConverter(featureSwitches).parse(text);
const getId = (text: string, name: string) => {
    const match = new MapElements(parse(text)).getEvolvedComponents().find(element => element.name === name);
    if (!match) throw new Error('Fixture did not produce an evolved component: ' + name);
    return String(match.id);
};

describe('Evolved component identity safety net', () => {
    const source = 'component A [0.9,0.2]\ncomponent B [0.8,0.3]\nevolve A->Alpha 0.6\nevolve B->Beta 0.7';
    const notFound = {found: false, sourceName: '', evolvedName: ''};

    test('resolves the exact evolution by its original component identity, not declaration order', () => {
        expect(getId(source, 'B')).toBe('2_evolved');
        expect(findEvolvedComponentInfo(source, '1_evolved')).toEqual({found: true, sourceName: 'A', evolvedName: 'Alpha'});
        expect(findEvolvedComponentInfo(source, '2_evolved')).toEqual({found: true, sourceName: 'B', evolvedName: 'Beta'});
    });

    test('unknown, non-evolved and unrelated identities return no target', () => {
        expect(findEvolvedComponentInfo(source, '999_evolved')).toEqual(notFound);
        expect(findEvolvedComponentInfo(source, '2')).toEqual(notFound);
        expect(findEvolvedComponentInfo(source, 'B_evolved')).toEqual(notFound);
        expect(findEvolvedComponentInfo('component C [0.4,0.3]', '1_evolved')).toEqual(notFound);
    });

    test('a valid renaming changes only the resolved display name and never the component identity', () => {
        const renamed = source.replace('B->Beta', 'B->Beta replacement');
        expect(getId(renamed, 'B')).toBe(getId(source, 'B'));
        expect(findEvolvedComponentInfo(renamed, getId(source, 'B'))).toEqual({
            found: true, sourceName: 'B', evolvedName: 'Beta replacement',
        });
        expect(parse(renamed).components).toEqual(parse(source).components);
    });

    test('quoted names and numeric suffixes round-trip through the actual map parser and delete only selected evolution', () => {
        const quoted = 'component "Order API" [0.8,0.2]\ncomponent "Inventory\\nCore" [0.5,0.4]\n'
            + 'evolve "Order API"->"Order API v2" 0.6\nevolve "Inventory\\nCore"->"Inventory Core v3" 0.9';
        const identity = getId(quoted, 'Inventory\nCore');
        const info = findEvolvedComponentInfo(quoted, identity);
        expect(info).toEqual({found: true, sourceName: 'Inventory\nCore', evolvedName: 'Inventory Core v3'});
        const deleted = new MapComponentDeleter().deleteEvolvedComponent(quoted, info.evolvedName);
        expect(deleted.updatedMapText).toBe(quoted.replace('\nevolve "Inventory\\nCore"->"Inventory Core v3" 0.9', ''));
        expect(parse(deleted.updatedMapText).components).toEqual(parse(quoted).components);
        expect(parse(deleted.updatedMapText).evolved).toHaveLength(1);
    });

    test('unquoted target containing a number is identified exactly', () => {
        const renamed = source.replace('B->Beta', 'B->Beta2');
        expect(findEvolvedComponentInfo(renamed, '2_evolved')).toEqual({found: true, sourceName: 'B', evolvedName: 'Beta2'});
        expect(new MapComponentDeleter().deleteEvolvedComponent(renamed, 'Beta2').updatedMapText).toBe(
            renamed.replace('\nevolve B->Beta2 0.7', ''),
        );
    });

    test('duplicate source and duplicate evolution declarations cannot be safely resolved', () => {
        const duplicate = source.replace('component B', 'component A');
        expect(findEvolvedComponentInfo(duplicate, '1_evolved')).toEqual(notFound);
        expect(findEvolvedComponentInfo(source + '\nevolve A->Another 0.8', '1_evolved')).toEqual(notFound);
    });

    test('identical evolved display names are ambiguous and refuse deletion', () => {
        const duplicate = source.replace('B->Beta', 'B->Alpha');
        expect(findEvolvedComponentInfo(duplicate, '1_evolved')).toEqual(notFound);
        expect(findEvolvedComponentInfo(duplicate, '2_evolved')).toEqual(notFound);
        expect(() => new MapComponentDeleter().deleteEvolvedComponent(duplicate, 'Alpha')).toThrow();
    });

    test('comment text is not an evolved target and parser-derived ids still resolve after a comment', () => {
        const commented = '/* Comment\nevolve B->Fake 0.4\n*/\n' + source;
        const identity = getId(commented, 'B');
        expect(findEvolvedComponentInfo(commented, identity)).toEqual({found: true, sourceName: 'B', evolvedName: 'Beta'});
        expect(() => new MapComponentDeleter().deleteEvolvedComponent(commented, 'Fake')).toThrow();
    });

    test('a plain evolution without an override is not mistaken for another named target', () => {
        const plain = source.replace('B->Beta', 'B');
        expect(findEvolvedComponentInfo(plain, '2_evolved')).toEqual(notFound);
    });
});

describe('live evolution declarations beside comments (issue #38, #56)', () => {
    const base = 'component A [0.9,0.2]\ncomponent B [0.8,0.3]\nevolve A->Alpha 0.6';
    const verify = (source: string, expected: string) => {
        const selected = findEvolvedComponentInfo(source, getId(source, 'B'));
        expect(selected).toEqual({found: true, sourceName: 'B', evolvedName: 'Beta'});
        const deleted = new MapComponentDeleter().deleteEvolvedComponent(source, selected.evolvedName);
        expect(deleted.updatedMapText).toBe(expected);
        expect(parse(deleted.updatedMapText).components).toEqual(parse(source).components);
        expect(parse(deleted.updatedMapText).evolved).toEqual(parse(source).evolved.filter(e => e.name !== 'B'));
    };

    test('deletes the live declaration before an inline block comment without deleting the comment', () => {
        verify(base + '\nevolve B->Beta 0.7 /* keep note */',
            base + '\n /* keep note */');
    });

    test('deletes a live suffix after a multiline closing delimiter while preserving comment bytes', () => {
        verify(base + '\n/* first line\ninside */evolve B->Beta 0.7 // trailing note',
            base + '\n/* first line\ninside */ // trailing note');
    });

    test('preserves leading and interleaved comments, later declarations and exact CRLF', () => {
        const source = (base + '\n/* before */ evolve B /* middle */->Beta 0.7 /* after */\nA->B').replace(/\n/g, '\r\n');
        const expected = (base + '\n/* before */  /* middle */ /* after */\nA->B').replace(/\n/g, '\r\n');
        verify(source, expected);
        expect(parse(expected).links).toEqual(parse(source).links);
    });

    test('preserves a trailing line-comment without removing its line', () => {
        verify(base + '\nevolve B->Beta 0.7 // reason\nA->B',
            base + '\n // reason\nA->B');
    });

    test('refuses deletion when the comment scanner cannot establish complete source ranges', () => {
        const incomplete = base + '\nevolve B->Beta 0.7 /* unfinished';
        expect(() => new MapComponentDeleter().deleteEvolvedComponent(incomplete, 'Beta')).toThrow();
    });

    test('refuses duplicate live overrides and unknown targets even beside comments', () => {
        const ambiguous = base + '\nevolve B->Alpha 0.7 /* same override */';
        expect(findEvolvedComponentInfo(ambiguous, getId(ambiguous, 'B')).found).toBe(false);
        expect(() => new MapComponentDeleter().deleteEvolvedComponent(ambiguous, 'Alpha')).toThrow();
        expect(() => new MapComponentDeleter().deleteEvolvedComponent(ambiguous, 'Unknown')).toThrow();
    });
});