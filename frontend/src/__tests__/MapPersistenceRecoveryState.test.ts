import {act, renderHook} from '@testing-library/react';
import {useState} from 'react';
import {useMapPersistence} from '../components/map/hooks/useMapPersistence';
import * as Defaults from '../constants/defaults';
import {LoadMap} from '../repository/LoadMap';
import {SaveMap} from '../repository/SaveMap';
import type {MapIteration} from '../repository/OwnApiWardleyMap';

jest.mock('next/router', () => ({push: jest.fn().mockResolvedValue(true)}));
jest.mock('../hooks/useI18n', () => ({useI18n: () => ({t: (key: string) => key})}));
jest.mock('../repository/LoadMap');
jest.mock('../repository/SaveMap');
const save = jest.mocked(SaveMap);
const load = jest.mocked(LoadMap);
const originalHash = window.location.hash;
const draftIterations = [{name: 'Original iteration', mapText: 'iteration draft'}, {name: 'Selected draft', mapText: 'selected iteration draft'}];
const initialUrl = 'original displayed URL';

function setup(initialId = 'existing', initialShouldLoad = true) {
    return renderHook(() => {
        const [currentId, setCurrentId] = useState(initialId);
        const [currentUrl, setCurrentUrl] = useState(initialUrl);
        const [mapPersistenceStrategy, setMapPersistenceStrategy] = useState<string>(Defaults.MapPersistenceStrategy.Legacy);
        const [mapText, mutateMapText] = useState('unsaved editor draft');
        const [mapIterations, setMapIterations] = useState<MapIteration[]>(draftIterations);
        const [currentIteration, setCurrentIteration] = useState(1);
        const [saveOutstanding, setSaveOutstanding] = useState(true);
        const [actionInProgress, setActionInProgress] = useState(false);
        const [shouldLoad, setShouldLoad] = useState(initialShouldLoad);
        const commands = useMapPersistence({currentId, currentUrl, mapPersistenceStrategy, mapText, mapIterations,
            currentIteration, saveOutstanding, setCurrentId, setMapPersistenceStrategy, setShouldLoad, setCurrentUrl,
            setSaveOutstanding, setActionInProgress, setMapIterations, setCurrentIteration, mutateMapText});
        return {commands, state: {currentId, currentUrl, mapPersistenceStrategy, mapText, mapIterations,
            currentIteration, saveOutstanding, actionInProgress, shouldLoad}};
    });
}
beforeEach(() => {
    save.mockReset();
    load.mockReset();
    jest.spyOn(window, 'alert').mockImplementation(() => {});
    window.location.hash = '#existing';
});
afterEach(() => {
    jest.restoreAllMocks();
    window.location.hash = originalHash;
});

test('real hook state recovers from a rejected save without losing draft or clearing dirty state', async () => {
    let reject!: (reason: Error) => void;
    save.mockImplementationOnce(() => new Promise<void>((_resolve, fail) => {reject = fail;}));
    const {result} = setup();
    const before = result.current.state;
    let settled!: Promise<unknown>;
    await act(async () => {
        settled = result.current.commands.saveMap().then(() => 'resolved', error => error);
    });
    expect(result.current.state.actionInProgress).toBe(true);
    expect(result.current.state.currentUrl).not.toBe(initialUrl);
    expect(save).toHaveBeenCalledWith(before.mapPersistenceStrategy,
        {mapText: before.mapText, mapIterations: before.mapIterations, imageData: '', readOnly: false},
        before.currentId, expect.any(Function));
    await act(async () => {reject(new Error('synthetic failed save')); await settled;});
    expect(result.current.state).toEqual(before);
    expect(await settled).toBe('resolved');
    expect(window.location.hash).toBe('#existing');
    expect(window.alert).toHaveBeenCalledTimes(1);
    expect(window.alert).toHaveBeenCalledWith('dialogs.saveError');
});

test('real hook state recovers from a rejected load and permits an explicit later retry', async () => {
    let reject!: (reason: Error) => void;
    load.mockImplementationOnce(() => new Promise<void>((_resolve, fail) => {reject = fail;}));
    const {result} = setup();
    const before = result.current.state;
    let settled!: Promise<unknown>;
    await act(async () => {
        settled = result.current.commands.loadFromRemoteStorage().then(() => 'resolved', error => error);
    });
    expect(result.current.state.actionInProgress).toBe(true);
    expect(result.current.state.currentUrl).not.toBe(initialUrl);
    await act(async () => {reject(new Error('synthetic failed load')); await settled;});
    expect(result.current.state).toEqual({...before, shouldLoad: false});
    expect(await settled).toBe('resolved');
    expect(window.location.hash).toBe('#existing');
    expect(window.alert).toHaveBeenCalledTimes(1);
    expect(window.alert).toHaveBeenCalledWith('dialogs.loadError');
    load.mockImplementationOnce(async (strategy, callback) => {
        callback(strategy, {mapText: 'retry loaded', mapIterations: [], imageData: '', readOnly: false});
    });
    await act(async () => {await result.current.commands.loadFromRemoteStorage();});
    expect(load).toHaveBeenCalledTimes(2);
    expect(result.current.state.mapText).toBe('retry loaded');
    expect(result.current.state.actionInProgress).toBe(false);
    expect(result.current.state.saveOutstanding).toBe(false);
    expect(window.alert).toHaveBeenCalledTimes(1);
});

test('successful first save updates identity, actual URL and dirty state only after callback', async () => {
    window.location.hash = '';
    let finish!: () => void;
    save.mockImplementationOnce(async (_strategy, _map, _hash, callback) => {
        await new Promise<void>(resolve => {finish = () => {void callback('new-id', 'saved').then(resolve);};});
    });
    const {result} = setup('', false);
    const before = result.current.state;
    let pending!: Promise<void>;
    await act(async () => {pending = result.current.commands.saveMap();});
    expect(result.current.state.currentId).toBe('');
    expect(result.current.state.saveOutstanding).toBe(true);
    expect(result.current.state.actionInProgress).toBe(true);
    await act(async () => {finish(); await pending;});
    expect(result.current.state).toEqual({...before, currentId: 'new-id', currentUrl: window.location.href, saveOutstanding: false});
    expect(window.location.hash).toBe('#new-id');
    expect(window.alert).not.toHaveBeenCalled();
});

test('successful load selects first loaded iteration and restores progress and actual URL', async () => {
    const iterations = [{name: 'First', mapText: 'first text'}, {name: 'Second', mapText: 'second text'}];
    const {result} = setup();
    const before = result.current.state;
    load.mockImplementationOnce(async (strategy, callback) => {
        callback(strategy, {mapText: 'remote base', mapIterations: iterations, imageData: '', readOnly: false});
    });
    await act(async () => {await result.current.commands.loadFromRemoteStorage();});
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith(before.mapPersistenceStrategy, expect.any(Function), before.currentId);
    expect(result.current.state).toEqual({...before, mapText: 'first text', mapIterations: iterations,
        currentIteration: 0, currentUrl: window.location.href, saveOutstanding: false, shouldLoad: false});
    expect(window.location.hash).toBe('#existing');
    expect(window.alert).not.toHaveBeenCalled();
});
