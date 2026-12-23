import {Plain, Presentation} from '../../constants/mapstyles';
import {MapPropertiesManager} from '../../services/MapPropertiesManager';
import PresentationExtractionStrategy from '../../conversion/PresentationExtractionStrategy';

describe('presentation style', () => {
    test('is opt-in with a contrasting background and does not mutate the default', () => {
        expect(Presentation.className).toBe('presentation');
        expect(Presentation.containerBackground).toBe('#f7f9fc');
        expect(Presentation.component.textColor).toBe('#0f172a');
        expect(Plain.className).toBe('plain');
        expect(Plain.containerBackground).toBe('white');
        expect(Plain.component.stroke).toBe('black');
    });
    test('round-trips through map settings without changing nodes and dependencies', () => {
        const original = 'style plain\ncomponent A [0.8, 0.5]\ncomponent B [0.4, 0.8]\nA->B';
        const updated = MapPropertiesManager.updateMapStyle(original, 'presentation').updatedMapText;
        expect(updated).toBe(original.replace('style plain', 'style presentation'));
        expect(new PresentationExtractionStrategy(updated).apply().presentation.style).toBe('presentation');
        expect(MapPropertiesManager.getCurrentStyle(updated)).toBe('presentation');
        expect(MapPropertiesManager.updateMapStyle(updated, 'plain').updatedMapText).toBe(original);
    });

    test.each(['plain', 'wardley', 'colour', 'color', 'handwritten', 'dark'] as const)(
        'replaces the existing %s style rather than adding a duplicate',
        (legacyStyle) => {
            const source = 'style ' + legacyStyle + '\ncomponent A [0.8, 0.5]';
            expect(MapPropertiesManager.updateMapStyle(source, 'presentation').updatedMapText)
                .toBe('style presentation\ncomponent A [0.8, 0.5]');
        },
    );
});
