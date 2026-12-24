import * as Defaults from '../constants/defaults';
import {OwnApiWardleyMap} from './OwnApiWardleyMap';
import {SaveStrategy} from './SaveStrategy';

export default class LegacySaveStrategy implements SaveStrategy {
    callback: (id: string, data: string) => void;

    constructor(callback: (id: string, data: string) => void) {
        this.callback = callback;
    }

    async save(map: OwnApiWardleyMap, hash: string) {
        let data;
        try {
            const response = await fetch(Defaults.ApiEndpoint + 'save', {
                method: 'POST',
                headers: {'Content-Type': 'application/json; charset=utf-8'},
                body: JSON.stringify({
                    id: hash ? (hash.includes('clone:') ? hash.split('clone:')[1] : hash) : '',
                    text: map.mapText,
                    mapIterations: JSON.stringify(map.mapIterations),
                }),
            });
            if (!response.ok) {
                throw new Error();
            }
            data = await response.json();
            if (typeof data !== 'object' || data === null || Array.isArray(data) ||
                typeof data.id !== 'string' || typeof data.text !== 'string' || typeof data.mapIterations !== 'string') {
                throw new Error();
            }
            const iterations: unknown = JSON.parse(data.mapIterations);
            if (!Array.isArray(iterations) || !iterations.every(iteration =>
                typeof iteration === 'object' && iteration !== null && !Array.isArray(iteration) &&
                typeof iteration.mapText === 'string' && typeof iteration.name === 'string')) {
                throw new Error();
            }
        } catch {
            throw new Error('Unable to save map');
        }
        this.callback(data.id, data);
    }
}
