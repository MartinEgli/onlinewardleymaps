import {LinkDeleter} from '../../services/LinkDeleter';
import {LinkDeletionStrategy} from '../../services/deletion/LinkDeletionStrategy';

describe.each([
    ['toolbar LinkDeleter', () => new LinkDeleter()],
    ['selection LinkDeletionStrategy', () => new LinkDeletionStrategy()],
] as const)('Exact link deletion: %s', (_name, createDeleter) => {
    test('selected endpoint names must match exactly, not substrings', () => {
        const source = 'DATA->B\nA->B\nA->Backend\n';
        expect(createDeleter().deleteLink(source, {start: 'A', end: 'B', line: 1})).toBe('DATA->B\nA->Backend\n');
    });

    test('selected direction matters for two independent dependencies', () => {
        const source = 'B->A\nA->B;selected\n';
        expect(createDeleter().deleteLink(source, {start: 'A', end: 'B', line: 1})).toBe('B->A\n');
    });

    test.each(['+>', '+<', '+<>', '->>'])('recognizes flow marker %s without deleting ordinary links', marker => {
        const source = `A->B;ordinary\nA${marker}B;flow\nC->D\n`;
        expect(createDeleter().deleteLink(source, {start: 'A', end: 'B', flow: true, line: 1})).toBe('A->B;ordinary\nC->D\n');
    });

    test.each(["+'events'>", "+'events'<", "+'events'<>"])('recognizes named native flow syntax %s', marker => {
        const source = `A+'other'>B\nA${marker}B;selected\nA->B\n`;
        expect(createDeleter().deleteLink(source, {start: 'A', end: 'B', flow: true, flowValue: 'events', line: 1})).toBe(
            "A+'other'>B\nA->B\n",
        );
    });

    test('preserves existing legacy valued-flow deletion', () => {
        const source = 'A->>B:data-archive\nA->>B:data\nA->B\n';
        expect(createDeleter().deleteLink(source, {start: 'A', end: 'B', flow: true, flowValue: 'data', line: 1})).toBe(
            'A->>B:data-archive\nA->B\n',
        );
    });

    test('a bidirectional link can be selected from either end', () => {
        expect(createDeleter().deleteLink('B<->A\nA->C', {start: 'A', end: 'B', flow: false, line: 0})).toBe('A->C');
    });

    test('respects exact line selection when endpoints occur more than once', () => {
        const source = '  A->B;keep first\n\nA->B;delete second\n A->B;keep third\n';
        expect(createDeleter().deleteLink(source, {start: 'A', end: 'B', line: 2})).toBe('  A->B;keep first\n\n A->B;keep third\n');
    });

    test('ambiguous duplicate identity with stale line is not destructive', () => {
        const source = 'A->B;first\nA->B;second\n';
        expect(createDeleter().deleteLink(source, {start: 'A', end: 'B', line: 99})).toBe(source);
    });

    test('a stale explicit line cannot delete a replacement even if unique', () => {
        const source = 'title Shop\nA->B\nC->D';
        expect(createDeleter().deleteLink(source, {start: 'A', end: 'B', line: 99})).toBe(source);
        expect(createDeleter().deleteLink(source, {start: 'A', end: 'B'})).toBe('title Shop\nC->D');
    });

    test('supports quoted and escaped component names while preserving untouched CRLF text', () => {
        const source = 'title Shop\r\n  "Database\\nService" -> "API \\"edge\\"" ;context\r\nC->D\r\n';
        expect(createDeleter().deleteLink(source, {start: 'Database\nService', end: 'API "edge"', line: 1})).toBe('title Shop\r\nC->D\r\n');
    });

    test('syntax-looking comments, notes and unrelated text do not get deleted', () => {
        const source = '// A->B\nnote A->B [0.2,0.3]\nevolve A->B 0.8\nDATA->B\n';
        expect(createDeleter().deleteLink(source, {start: 'A', end: 'B', line: 0})).toBe(source);
    });

    test('multiline comments starting after map content are also left unchanged', () => {
        const source = 'title Shop /* comment\nA->B\n*/\nC->D';
        expect(createDeleter().deleteLink(source, {start: 'A', end: 'B', line: 1})).toBe(source);
    });

    test('invalid endpoint or missing links leave source unchanged', () => {
        const source = 'component A [0.9,0.3]\nA->B';
        expect(createDeleter().deleteLink(source, {start: '', end: 'B', line: 1})).toBe(source);
        expect(createDeleter().deleteLink(source, {start: 'C', end: 'D', line: 2})).toBe(source);
    });
    test('unknown line does not select physical line zero from duplicate links', () => {
        const source = 'A->B;first\nA->B;second';
        expect(createDeleter().deleteLink(source, {start: 'A', end: 'B', line: -1})).toBe(source);
    });
    test('does not fall back to another duplicate when the selected line shares a block comment', () => {
        const source = 'A->B\nA->B /* keep note */';
        expect(createDeleter().deleteLink(source, {start: 'A', end: 'B', line: 1})).toBe(source);
    });
});
