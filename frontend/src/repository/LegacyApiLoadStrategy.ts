import * as Defaults from '../constants/defaults';
import {LoadStrategy} from './LoadStrategy';

interface FetchedData {
    id: string;
    text: string;
    mapIterations?: string;
}

interface ProcessedData {
    id: string;
    mapText: string;
    mapIterations: any[];
}

export class LegacyLoadStrategy extends LoadStrategy {
    async load(id: string): Promise<void> {
        let newObj: ProcessedData;
        try {
            const fetchUrl: string = `${Defaults.ApiEndpoint}fetch?id=${encodeURIComponent(id)}`;
            const response: Response = await fetch(fetchUrl);
            if (!response.ok) {
                throw new Error();
            }
            const payload: unknown = await response.json();
            if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
                throw new Error();
            }
            const data = payload as Partial<FetchedData>;
            if (typeof data.id !== 'string' || typeof data.text !== 'string' ||
                (data.mapIterations !== undefined && typeof data.mapIterations !== 'string')) {
                throw new Error();
            }
            const iterations: unknown = data.mapIterations ? JSON.parse(data.mapIterations) : [];
            if (!Array.isArray(iterations) || !iterations.every(iteration =>
                typeof iteration === 'object' && iteration !== null && !Array.isArray(iteration) &&
                typeof iteration.mapText === 'string' && typeof iteration.name === 'string')) {
                throw new Error();
            }
            newObj = {id: data.id, mapText: data.text, mapIterations: iterations};
        } catch {
            throw new Error('Unable to load map');
        }

        this.callback(Defaults.MapPersistenceStrategy.Legacy, newObj);
    }
}
