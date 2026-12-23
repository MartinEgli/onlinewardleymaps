import {featureSwitches} from '../constants/featureswitches';
import {UnifiedConverter} from '../conversion/UnifiedConverter';

export interface EvolvedComponentInfo {
    evolvedName: string;
    sourceName: string;
    found: boolean;
}

const notFound = (): EvolvedComponentInfo => ({evolvedName: '', sourceName: '', found: false});

/**
 * Resolve the actual evolved component selected by the renderer.
 * MapElements generates the evolved id from the parsed source component id.
 * Use that same parsed model instead of guessing from the first evolve line.
 */
export function findEvolvedComponentInfo(mapText: string, evolvedComponentId: string): EvolvedComponentInfo {
    if (!evolvedComponentId.endsWith('_evolved')) return notFound();

    const sourceId = evolvedComponentId.slice(0, -'_evolved'.length);
    try {
        const converter = new UnifiedConverter(featureSwitches);
        const map = converter.parse(mapText);
        const components = converter.getAllComponents(map);
        const candidates = components.filter(component => String(component.id) === sourceId);
        if (candidates.length !== 1) return notFound();

        const sourceName = candidates[0].name;
        if (components.filter(component => component.name === sourceName).length !== 1) return notFound();

        const evolutions = map.evolved.filter(evolved => evolved.name === sourceName);
        if (evolutions.length !== 1 || !evolutions[0].override) return notFound();

        const evolvedName = evolutions[0].override;
        // Existing edit/delete operations address the named override. Do not pass
        // a target that could resolve to more than one evolution declaration.
        if (map.evolved.filter(evolved => evolved.override === evolvedName).length !== 1) return notFound();

        return {evolvedName, sourceName, found: true};
    } catch {
        // An invalid map must never produce an unrelated mutation target.
        return notFound();
    }
}
