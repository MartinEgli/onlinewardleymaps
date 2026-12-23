import TitleExtractionStrategy from '../../conversion/TitleExtractionStrategy';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {MapTitleManager} from '../../services/MapTitleManager';
import {IProvideFeatureSwitches} from '../../types/base';

const parse = (source: string) => new UnifiedConverter({enableNewPipelines: false} as IProvideFeatureSwitches).parse(source);

describe('title keyword is consumed only once (issue #69)', () => {
    test.each(['Map title for review', 'title title title text', 'Architecture title and title choices'])(
        'preserves complete title %j',
        title => {
            expect(parse(MapTitleManager.generateTitleDSL(title)).title).toBe(title);
        },
    );

    test('round-trips a title through the existing title editor service', () => {
        const original = 'title Original\ncomponent A [0.8,0.2]';
        const title = 'New title for title review';
        const updated = MapTitleManager.updateMapTitle(original, title).updatedMapText;
        expect(MapTitleManager.getCurrentTitle(updated)).toBe(title);
        expect(parse(updated).title).toBe(title);
        expect(parse(updated).components).toEqual(parse(original).components);
    });

    test.each([
        ['title Ordinary', 'Ordinary'],
        ['title    With spaces   ', 'With spaces'],
        ['title ', ''],
        ['', 'Untitled Map'],
        ['title', 'Untitled Map'],
        ['titleService->B', 'Untitled Map'],
        ['// title Hidden\ntitle Visible title text // comment', 'Visible title text'],
    ])('keeps existing title grammar and ignores non-title prefixes %j', (source, expected) => {
        const cleaned = new UnifiedConverter({enableNewPipelines: false} as IProvideFeatureSwitches).stripComments(source);
        expect(new TitleExtractionStrategy(cleaned).apply().title).toBe(expected);
    });
});
