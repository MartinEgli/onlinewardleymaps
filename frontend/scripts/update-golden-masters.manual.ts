/**
 * Explicit regeneration only: npm run golden:update.
 * This file is outside Jest's normal test discovery and is not a regression test.
 */
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {featureSwitches} from '../src/constants/featureswitches';
import {UnifiedConverter} from '../src/conversion/UnifiedConverter';
import {MapElements} from '../src/processing/MapElements';

const fixtures = resolve(__dirname, '../src/__tests__');

test('regenerate reviewed map golden fixture baselines explicitly', () => {
    const source = readFileSync(resolve(fixtures, 'GoldenMasterMapText.txt'), 'utf8');
    const parsed = new UnifiedConverter({...featureSwitches, enableNewPipelines: true}).parse(source);
    const elements = new MapElements(parsed);
    const merged = elements.getMergedComponents();

    const snapshots: Record<string, unknown> = {
        'GoldenMasterConverterOutput.txt': parsed,
        'GoldenMasterMapElementsMergedElements.txt': merged,
        'GoldenMasterMapElementsPipeline.txt': elements.getPipelineComponents(),
        'GoldenMasterMapElementsEvolve.txt': elements.getEvolvingComponents(),
        'GoldenMasterMapElementsEvolved.txt': elements.getEvolvedComponents(),
        'GoldenMasterMapElementsNonEvolved.txt': merged.filter(element => !element.evolved),
        'GoldenMasterGetNoneEvolvedOrEvolvingElements.txt': merged.filter(element => !element.evolved && !element.evolving),
        'GoldenMasterGetNoneEvolvingElements.txt': merged.filter(element => !element.evolving),
    };

    for (const [name, value] of Object.entries(snapshots)) {
        const content = JSON.stringify(value);
        // Maintain the existing tracked comparison copies as part of explicit regeneration only.
        for (const file of [name, name.replace('.txt', '_new.txt')]) {
            const destination = resolve(fixtures, file);
            if (readFileSync(destination, 'utf8') !== content) {
                writeFileSync(destination, content, 'utf8');
            }
        }
    }
});
