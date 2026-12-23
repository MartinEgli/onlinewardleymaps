import {featureSwitches} from '../../constants/featureswitches';
import Converter from '../../conversion/Converter';
import LinksExtractionStrategy from '../../conversion/LinksExtractionStrategy';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {LinkDeleter} from '../../services/LinkDeleter';

describe('named flow source identity (#52)', () => {
    it.each([
        ['>', true, false],
        ['<', false, true],
        ['<>', true, true],
    ])('parses a single named %s flow, retaining context and historical direction flags', (operator, future, past) => {
        const source = `"Sender\\nAPI"+'Orders'${operator}"Receiver\\nAPI"; contract v2`;
        const result = new LinksExtractionStrategy(source).apply();
        expect(result.errors).toEqual([]);
        expect(result.links).toHaveLength(1);
        expect(result.links[0]).toMatchObject({
            start: 'Sender\nAPI',
            end: 'Receiver\nAPI',
            flow: true,
            flowValue: 'Orders',
            future,
            past,
            context: 'contract v2',
            line: 0,
        });
    });

    it.each([
        ['->', false, false, false],
        ['+>', true, false, false],
        ['+<', true, true, false],
        ['+<>', true, false, true],
    ])('retains ordinary %s syntax and source index', (operator, flow, future, past) => {
        const source = `component A [0,0]\nA${operator}B; context`;
        const result = new LinksExtractionStrategy(source).apply();
        expect(result.links).toHaveLength(1);
        expect(result.links[0]).toMatchObject({start: 'A', end: 'B', line: 1, flow, future, past, context: 'context'});
    });

    it('retains the original source line after stripped multiline comments and CRLF', () => {
        const source = [
            'component A [0.8,0.2]',
            '/* comment',
            'A->B',
            '*/',
            'component B [0.2,0.8]',
            '// source note',
            '',
            "A+'Orders'>B; first",
            "A+'Orders'>B; second",
        ].join('\r\n');
        const legacy = new Converter(featureSwitches);
        expect(legacy.stripComments(source).split('\n').length).toBe(9);
        const map = new UnifiedConverter(featureSwitches).parse(source);
        expect(map.links).toHaveLength(2);
        expect(map.links.map(link => ({line: link.line, value: link.flowValue, context: link.context}))).toEqual([
            {line: 7, value: 'Orders', context: 'first'},
            {line: 8, value: 'Orders', context: 'second'},
        ]);
        const selected = map.links[1];
        expect(selected.line).toBe(8);
        const changed = new LinkDeleter().deleteLink(source, {...selected, line: selected.line!});
        expect(changed).toBe(source.substring(0, source.lastIndexOf('\r\n')));
        expect(new UnifiedConverter(featureSwitches).parse(changed).links).toHaveLength(1);
    });
});
