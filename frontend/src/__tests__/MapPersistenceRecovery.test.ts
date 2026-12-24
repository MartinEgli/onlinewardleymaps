import {act, renderHook} from '@testing-library/react';
import {useMapPersistence} from '../components/map/hooks/useMapPersistence';
import * as Defaults from '../constants/defaults';
import {LoadMap} from '../repository/LoadMap';
import {SaveMap} from '../repository/SaveMap';

jest.mock('next/router', () => ({push: jest.fn().mockResolvedValue(true)}));
jest.mock('../hooks/useI18n', () => ({useI18n: () => ({t: (key: string) => key})}));
jest.mock('../repository/LoadMap');
jest.mock('../repository/SaveMap');

const save = jest.mocked(SaveMap);
const load = jest.mocked(LoadMap);
const originalHash = window.location.hash;

function setup() {
    const props = {
        currentId: 'existing',
        currentUrl: 'original displayed URL',
        mapPersistenceStrategy: Defaults.MapPersistenceStrategy.Legacy,
        mapText: 'unsaved draft',
        mapIterations: [{name: 'Draft', mapText: 'iteration'}],
        currentIteration: 0,
        saveOutstanding: true,
        setCurrentId: jest.fn(),
        setMapPersistenceStrategy: jest.fn(),
        setShouldLoad: jest.fn(),
        setCurrentUrl: jest.fn(),
        setSaveOutstanding: jest.fn(),
        setActionInProgress: jest.fn(),
        setMapIterations: jest.fn(),
        setCurrentIteration: jest.fn(),
        mutateMapText: jest.fn(),
    };
    const hook = renderHook(() => useMapPersistence(props));
    return {...hook, props};
}

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(window, 'alert').mockImplementation(() => {});
    window.location.hash = '#existing';
});
afterEach(() => {
    jest.restoreAllMocks();
    window.location.hash = originalHash;
});

test('rejected save clears progress, restores URL, preserves draft and reports translated failure', async () => {
    save.mockRejectedValueOnce(new Error('network'));
    const {result, props} = setup();
    await act(async () => {
        await result.current.saveMap();
    });
    expect(props.setActionInProgress.mock.calls).toEqual([[true], [false]]);
    expect(props.setCurrentUrl).toHaveBeenLastCalledWith(props.currentUrl);
    expect(props.setSaveOutstanding).not.toHaveBeenCalled();
    expect(props.setCurrentId).not.toHaveBeenCalled();
    expect(props.mutateMapText).not.toHaveBeenCalled();
    expect(props.setMapIterations).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#existing');
    expect(window.alert).toHaveBeenCalledWith('dialogs.saveError');
});

test('rejected load clears progress, prevents retry loop and preserves the existing draft', async () => {
    load.mockRejectedValueOnce(new Error('network'));
    const {result, props} = setup();
    await act(async () => {
        await result.current.loadFromRemoteStorage();
    });
    expect(props.setActionInProgress.mock.calls).toEqual([[true], [false]]);
    expect(props.setCurrentUrl).toHaveBeenLastCalledWith(props.currentUrl);
    expect(props.setShouldLoad).toHaveBeenCalledWith(false);
    expect(props.setCurrentId).not.toHaveBeenCalled();
    expect(props.mutateMapText).not.toHaveBeenCalled();
    expect(props.setMapIterations).not.toHaveBeenCalled();
    expect(props.setCurrentIteration).not.toHaveBeenCalled();
    expect(props.setSaveOutstanding).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#existing');
    expect(window.alert).toHaveBeenCalledWith('dialogs.loadError');
});

test('duplicate load while in flight does not repeat request; success still updates state', async () => {
    let finish: (() => void) | undefined;
    load.mockImplementationOnce((_strategy, callback) => new Promise(resolve => {
        finish = () => {
            callback(Defaults.MapPersistenceStrategy.Legacy, {id: 'existing', mapText: 'loaded', mapIterations: []});
            resolve();
        };
    }));
    const {result, props} = setup();
    await act(async () => {
        const pending = result.current.loadFromRemoteStorage();
        await result.current.loadFromRemoteStorage();
        expect(load).toHaveBeenCalledTimes(1);
        finish!();
        await pending;
    });
    expect(props.mutateMapText).toHaveBeenCalledWith('loaded');
    expect(props.setSaveOutstanding).toHaveBeenCalledWith(false);
    expect(props.setActionInProgress).toHaveBeenLastCalledWith(false);
    expect(window.alert).not.toHaveBeenCalled();
});

test('save retry succeeds after a handled failure and clears dirty state only on success', async () => {
    save.mockRejectedValueOnce(new Error('network'));
    save.mockImplementationOnce(async (_strategy, _map, _hash, callback) => {
        await callback('existing', JSON.stringify({id: 'existing'}));
    });
    const {result, props} = setup();
    await act(async () => { await result.current.saveMap(); });
    expect(props.setSaveOutstanding).not.toHaveBeenCalled();
    await act(async () => { await result.current.saveMap(); });
    expect(props.setSaveOutstanding).toHaveBeenCalledWith(false);
    expect(props.setCurrentId).toHaveBeenCalledWith('existing');
    expect(props.setCurrentUrl).toHaveBeenLastCalledWith(window.location.href);
    expect(props.setActionInProgress).toHaveBeenLastCalledWith(false);
    expect(window.alert).toHaveBeenCalledTimes(1);
});
