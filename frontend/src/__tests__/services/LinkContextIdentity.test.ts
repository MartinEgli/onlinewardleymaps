import {featureSwitches} from '../../constants/featureswitches';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {updateLinkContextText} from '../../utils/linkTextUpdate';
import {LinkDeleter} from '../../services/LinkDeleter';

const parse = (source: string) => new UnifiedConverter(featureSwitches).parse(source);

describe('exact link context source identity (#52)', () => {
    test('only updates the selected ordinary duplicate and preserves CRLF and comment', () => {
        const source = 'A->B; first\r\nA->B; selected // keep note\r\nC->D';
        const map = parse(source);
        const changed = updateLinkContextText(source, map.links[1], 'updated');
        expect(changed.result.success).toBe(true);
        expect(changed.mapText).toBe('A->B; first\r\nA->B; updated // keep note\r\nC->D');
        expect(parse(changed.mapText).links.map(link => link.context)).toEqual(['first', 'updated', undefined]);
    });

    test('updates exactly one named flow and preserves marker, flow label, and other contexts', () => {
        const source = '/* context */\nA->B; ordinary\nA+\'Orders\'>B; first\nA+\'Orders\'>B; selected';
        const map = parse(source);
        const changed = updateLinkContextText(source, map.links[2], 'reviewed');
        expect(changed.result.success).toBe(true);
        expect(changed.mapText).toBe(source.replace('; selected', '; reviewed'));
        expect(parse(changed.mapText).links).toEqual([map.links[0], map.links[1], {...map.links[2], context: 'reviewed'}]);
    });

    test('does not edit ambiguous or stale explicit source identity', () => {
        const source = 'A->B; first\nA->B; second';
        const map = parse(source);
        for (const link of [{...map.links[1], line: undefined}, {...map.links[1], line: 99}, {...map.links[1], line: 0}]) {
            const changed = updateLinkContextText(source, link, 'must not edit');
            expect(changed.result.success).toBe(false);
            expect(changed.mapText).toBe(source);
        }
    });

    test('fails closed rather than removing a shared block comment', () => {
        const source = 'A->B; keep /* unrelated block */\nC->D';
        const map = parse(source);
        const changed = updateLinkContextText(source, map.links[0], 'must not edit');
        expect(changed.result.success).toBe(false);
        expect(changed.mapText).toBe(source);
        expect(new LinkDeleter().deleteLink(source, {...map.links[0], line: 0})).toBe(source);
    });

    test('preserves a trailing line comment when deleting the selected dependency', () => {
        const source = '  A->B; selected // keep exactly this note\r\nC->D';
        const map = parse(source);
        expect(new LinkDeleter().deleteLink(source, {...map.links[0], line: 0})).toBe('  // keep exactly this note\r\nC->D');
    });

    test('can add or remove a context without changing a true line comment or accepting syntax delimiters', () => {
        const source = 'A->B // keep note\r\nC->D';
        const map = parse(source);
        const added = updateLinkContextText(source, map.links[0], 'new');
        expect(added.result.success).toBe(true);
        expect(added.mapText).toBe('A->B;new // keep note\r\nC->D');
        const removed = updateLinkContextText(added.mapText, parse(added.mapText).links[0], '');
        expect(removed.result.success).toBe(true);
        expect(removed.mapText).toBe(source);
        for (const value of ['a;b', 'a\nb', 'a // b', 'a /* b']) {
            const rejected = updateLinkContextText(source, map.links[0], value);
            expect(rejected.result.success).toBe(false);
            expect(rejected.mapText).toBe(source);
        }
    });

    test.each([
        ['A->B', 'A->B; added'],
        ['A->B; before', 'A->B; after'],
        ["A+'Orders'>B", "A+'Orders'<B"],
        ["A+'Orders'>B", "A+'Orders'<>B"],
    ])('does not mutate externally changed context or marker: %s', (oldSource, source) => {
        const selection = parse(oldSource).links[0];
        expect(updateLinkContextText(source, selection, 'new').mapText).toBe(source);
        expect(new LinkDeleter().deleteLink(source, selection)).toBe(source);
    });

    test('preserves exact quoted declarations, and refuses mutation of unknown syntax', () => {
        const source = '  "Service [A]" -> "Payment"; original\r\nC->D';
        const changed = updateLinkContextText(source, {start: 'Service [A]', end: 'Payment', flow: false, line: 0, context: 'original'}, 'reviewed');
        expect(changed.result.success).toBe(true);
        expect(changed.mapText).toBe('  "Service [A]" -> "Payment"; reviewed\r\nC->D');
        const unknown = updateLinkContextText(source, {start: 'missing', end: 'Payment', flow: false, line: 0}, 'bad');
        expect(unknown.result.success).toBe(false);
        expect(unknown.mapText).toBe(source);
    });
});
