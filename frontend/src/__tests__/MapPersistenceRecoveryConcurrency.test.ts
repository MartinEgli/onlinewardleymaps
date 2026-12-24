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
const save = jest.mocked(SaveMap), load = jest.mocked(LoadMap);
const initialUrl = 'original displayed URL';
const originalHash = window.location.hash;
const draftIterations = [{name: 'Draft', mapText: 'iteration draft'}];

function setup() {
    return renderHook(() => {
        const [currentId, setCurrentId] = useState('existing');
        const [currentUrl, setCurrentUrl] = useState(initialUrl);
        const [mapPersistenceStrategy, setMapPersistenceStrategy] = useState<string>(Defaults.MapPersistenceStrategy.Legacy);
        const [mapText, mutateMapText] = useState('draft one');
        const [mapIterations, setMapIterations] = useState<MapIteration[]>(draftIterations);
        const [currentIteration, setCurrentIteration] = useState(0);
        const [saveOutstanding, setSaveOutstanding] = useState(true);
        const [actionInProgress, setActionInProgress] = useState(false);
        const [shouldLoad, setShouldLoad] = useState(true);
        const commands = useMapPersistence({currentId, currentUrl, mapPersistenceStrategy, mapText, mapIterations,
            currentIteration, saveOutstanding, setCurrentId, setMapPersistenceStrategy, setShouldLoad, setCurrentUrl,
            setSaveOutstanding, setActionInProgress, setMapIterations, setCurrentIteration, mutateMapText});
        return {commands, replaceId: setCurrentId, edit: mutateMapText, state: {currentId, currentUrl, mapPersistenceStrategy,
            mapText, mapIterations, currentIteration, saveOutstanding, actionInProgress, shouldLoad}};
    });
}

function deferred() {
    let resolve!: () => void, reject!: (e: Error) => void;
    const promise = new Promise<void>((yes, no) => {resolve = yes; reject = no;});
    return {promise, resolve, reject: () => reject(new Error('synthetic rejection'))};
}
function loaded(mapText: string) {
    return {mapText, mapIterations: [], imageData: '', readOnly: false};
}
beforeEach(() => {
    save.mockReset(); load.mockReset();
    jest.spyOn(window, 'alert').mockImplementation(() => {});
    window.location.hash = '#existing';
});
afterEach(() => {jest.restoreAllMocks(); window.location.hash = originalHash;});

test.each(['intermediate','final'] as const)('two distinct draft saves: rejection recovery %s state', async (check) => {
    const first = deferred(), second = deferred();
    save.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
    const {result} = setup();
    let p1!: Promise<void>, p2!: Promise<void>;
    await act(async () => {p1 = result.current.commands.saveMap();});
    await act(async () => {result.current.edit('draft two');});
    await act(async () => {p2 = result.current.commands.saveMap();});
    await act(async () => {first.reject(); await p1;});
    // Capture the intermediate observation before settling the next operation.
    const intermediate = {...result.current.state};
    // The second distinct save may be queued, but must not be silently dropped.
    const requests = save.mock.calls.map(c => c[1].mapText);
    await act(async () => {if(requests.length === 2) second.reject(); else second.resolve(); await p2;});
    expect(requests).toEqual(['draft one', 'draft two']);
    if(check==='intermediate') {
        expect(intermediate.actionInProgress).toBe(true);
        expect(intermediate.currentUrl).not.toBe(initialUrl);
        return;
    }
    expect(result.current.state).toMatchObject({currentUrl: initialUrl, actionInProgress: false, saveOutstanding: true,
        currentId: 'existing', mapText: 'draft two', mapIterations: draftIterations});
    expect(window.location.hash).toBe('#existing');
});

test('same-ID duplicate load is suppressed while original valid callback still commits', async () => {
    const first=deferred();
    let callback!: Parameters<typeof LoadMap>[1];
    load.mockImplementationOnce((_strategy, cb) => {callback=cb; return first.promise;});
    const {result} = setup();
    let p1!:Promise<void>, p2!:Promise<void>;
    await act(async () => {p1=result.current.commands.loadFromRemoteStorage(); p2=result.current.commands.loadFromRemoteStorage();});
    const calls = load.mock.calls.length;
    await act(async () => {callback(Defaults.MapPersistenceStrategy.Legacy, loaded('valid'));first.resolve();await Promise.all([p1,p2]);});
    expect(calls).toBe(1);
    expect(result.current.state).toMatchObject({mapText:'valid', actionInProgress:false, saveOutstanding:false, shouldLoad:false});
});

test.each(['reject','success'] as const)('different-ID load replacement survives old %s without stale commit', async (outcome) => {
    const first=deferred(), second=deferred();
    let cb1!: Parameters<typeof LoadMap>[1], cb2!: Parameters<typeof LoadMap>[1];
    load.mockImplementationOnce((_s, cb)=>{cb1=cb;return first.promise;})
        .mockImplementationOnce((_s, cb)=>{cb2=cb;return second.promise;});
    const {result}=setup();
    let p1!:Promise<void>, p2!:Promise<void>;
    await act(async()=>{p1=result.current.commands.loadFromRemoteStorage();});
    await act(async()=>{result.current.replaceId('replacement'); window.location.hash='#replacement';});
    await act(async()=>{p2=result.current.commands.loadFromRemoteStorage();});
    await act(async()=>{
        if(outcome==='reject') first.reject();
        else {cb1(Defaults.MapPersistenceStrategy.Legacy,loaded('stale old'));first.resolve();}
        await first.promise.catch(()=>{});
    });
    const mid={...result.current.state};
    const ids=load.mock.calls.map(c=>c[2]);
    // Only deliver if the replacement was actually requested. No manufactured callback.
    if(cb2) await act(async()=>{cb2(Defaults.MapPersistenceStrategy.Legacy,loaded('fresh replacement'));second.resolve();});
    await act(async()=>{await Promise.all([p1,p2]);});
    expect(ids).toEqual(['existing','replacement']);
    expect(mid.mapText).not.toBe('stale old');
    expect(mid.actionInProgress).toBe(true);
    expect(result.current.state).toMatchObject({currentId:'replacement', mapText:'fresh replacement',actionInProgress:false,
        saveOutstanding:false,shouldLoad:false,currentUrl:window.location.href});
    expect(window.location.hash).toBe('#replacement');
});

test('defensive mock timing: callback delivered after rejected load is settled cannot mutate preserved draft', async()=>{
    const first=deferred();
    let stale!:Parameters<typeof LoadMap>[1];
    load.mockImplementationOnce((_s,cb)=>{stale=cb;return first.promise;});
    const {result}=setup();
    let pending!:Promise<void>;
    await act(async()=>{pending=result.current.commands.loadFromRemoteStorage();});
    await act(async()=>{first.reject();await pending;});
    const before={...result.current.state};
    await act(async()=>{stale(Defaults.MapPersistenceStrategy.Legacy,loaded('late stale text'));});
    expect(result.current.state).toEqual(before);
    expect(window.location.hash).toBe('#existing');
});

test('defensive mock timing: callback delivered after rejected save is settled cannot clear dirty state or change identity', async()=>{
    const first=deferred();
    let stale!:Parameters<typeof SaveMap>[3];
    save.mockImplementationOnce((_s,_m,_h,cb)=>{stale=cb;return first.promise;});
    const {result}=setup();
    let pending!:Promise<void>;
    await act(async()=>{pending=result.current.commands.saveMap();});
    await act(async()=>{first.reject();await pending;});
    const before={...result.current.state};
    await act(async()=>{await stale('stale-id','late');});
    expect(result.current.state).toEqual(before);
    expect(window.location.hash).toBe('#existing');
});


test('defensive mock timing: rejected old load cannot commit after a later different-ID load succeeds', async()=>{
    const first=deferred(), second=deferred();
    let stale!:Parameters<typeof LoadMap>[1], fresh!:Parameters<typeof LoadMap>[1];
    load.mockImplementationOnce((_s,cb)=>{stale=cb;return first.promise;})
        .mockImplementationOnce((_s,cb)=>{fresh=cb;return second.promise;});
    const {result}=setup();
    let pending!:Promise<void>, retry!:Promise<void>;
    await act(async()=>{pending=result.current.commands.loadFromRemoteStorage();});
    await act(async()=>{first.reject();await pending;});
    await act(async()=>{result.current.replaceId('replacement');window.location.hash='#replacement';});
    await act(async()=>{retry=result.current.commands.loadFromRemoteStorage();});
    await act(async()=>{fresh(Defaults.MapPersistenceStrategy.Legacy,loaded('fresh replacement'));second.resolve();await retry;});
    expect(result.current.state).toMatchObject({currentId:'replacement',mapText:'fresh replacement',saveOutstanding:false,actionInProgress:false});
    const before={...result.current.state};
    await act(async()=>{stale(Defaults.MapPersistenceStrategy.Legacy,loaded('old late result'));});
    expect(result.current.state).toEqual(before);
    expect(window.location.hash).toBe('#replacement');
});
