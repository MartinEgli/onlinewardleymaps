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

function setup(initialId = 'existing') {
    return renderHook(() => {
        const [currentId, setCurrentId] = useState(initialId);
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

test('same-target write order and dirty snapshot: queued save only begins after original settles',async()=>{
    const first=deferred(),second=deferred();
    let cb1!:Parameters<typeof SaveMap>[3],cb2!:Parameters<typeof SaveMap>[3];
    save.mockImplementationOnce((_s,_m,_h,cb)=>{cb1=cb;return first.promise;})
        .mockImplementationOnce((_s,_m,_h,cb)=>{cb2=cb;return second.promise;});
    const {result}=setup();
    let p1!:Promise<void>,p2!:Promise<void>;
    await act(async()=>{p1=result.current.commands.saveMap();});
    await act(async()=>{result.current.edit('draft two');});
    await act(async()=>{p2=result.current.commands.saveMap();});
    expect(save.mock.calls.map(c=>c[1].mapText)).toEqual(['draft one']);
    await act(async()=>{await cb1('existing','first');first.resolve();await p1;});
    expect(save.mock.calls.map(c=>c[1].mapText)).toEqual(['draft one','draft two']);
    expect(result.current.state).toMatchObject({saveOutstanding:true,actionInProgress:true,mapText:'draft two'});
    await act(async()=>{await cb2('existing','second');second.resolve();await p2;});
    expect(result.current.state).toMatchObject({saveOutstanding:false,actionInProgress:false,mapText:'draft two',currentUrl:window.location.href});
});
test('newer unsaved draft reuses target created by earlier queued write',async()=>{
    window.location.hash='';
    const first=deferred(),second=deferred();
    let cb1!:Parameters<typeof SaveMap>[3],cb2!:Parameters<typeof SaveMap>[3];
    save.mockImplementationOnce((_s,_m,_h,cb)=>{cb1=cb;return first.promise;})
        .mockImplementationOnce((_s,_m,_h,cb)=>{cb2=cb;return second.promise;});
    const {result}=setup('');
    let p1!:Promise<void>,p2!:Promise<void>;
    await act(async()=>{p1=result.current.commands.saveMap();});
    await act(async()=>{result.current.edit('draft two');});
    await act(async()=>{p2=result.current.commands.saveMap();});
    await act(async()=>{await cb1('new-id','first');first.resolve();await p1;});
    expect(save.mock.calls.map(c=>c[2])).toEqual(['','new-id']);
    expect(result.current.state.currentId).toBe('');
    await act(async()=>{await cb2('new-id','second');second.resolve();await p2;});
    expect(result.current.state).toMatchObject({currentId:'new-id',mapText:'draft two',saveOutstanding:false,actionInProgress:false});
    expect(window.location.hash).toBe('#new-id');
});
test('editing after a save begins keeps the unsaved state even on success',async()=>{
    const first=deferred();let cb!:Parameters<typeof SaveMap>[3];
    save.mockImplementationOnce((_s,_m,_h,callback)=>{cb=callback;return first.promise;});
    const {result}=setup();let p!:Promise<void>;
    await act(async()=>{p=result.current.commands.saveMap();});
    await act(async()=>{result.current.edit('edited later');});
    await act(async()=>{await cb('existing','saved');first.resolve();await p;});
    expect(result.current.state).toMatchObject({mapText:'edited later',saveOutstanding:true,actionInProgress:false});
});
test('new-map action invalidates the pending save callback and pending indicator',async()=>{
    const first=deferred();let cb!:Parameters<typeof SaveMap>[3];
    save.mockImplementationOnce((_s,_m,_h,callback)=>{cb=callback;return first.promise;});
    const {result}=setup();let p!:Promise<void>;
    await act(async()=>{p=result.current.commands.saveMap();});
    await act(async()=>{result.current.commands.newMap(Defaults.MapPersistenceStrategy.Legacy);});
    const before={...result.current.state};
    expect(before).toMatchObject({currentId:'',mapText:'',actionInProgress:false});
    await act(async()=>{await cb('old-id','saved');first.resolve();await p;});
    expect(result.current.state).toEqual(before);
});
test('replacement load succeeds before old operation settles; stale callback cannot overwrite it',async()=>{
    const first=deferred(),second=deferred();
    let cb1!:Parameters<typeof LoadMap>[1],cb2!:Parameters<typeof LoadMap>[1];
    load.mockImplementationOnce((_s,cb)=>{cb1=cb;return first.promise;}).mockImplementationOnce((_s,cb)=>{cb2=cb;return second.promise;});
    const {result}=setup();let p1!:Promise<void>,p2!:Promise<void>;
    await act(async()=>{p1=result.current.commands.loadFromRemoteStorage();});
    await act(async()=>{result.current.replaceId('replacement');window.location.hash='#replacement';});
    await act(async()=>{p2=result.current.commands.loadFromRemoteStorage();});
    await act(async()=>{cb2(Defaults.MapPersistenceStrategy.Legacy,loaded('fresh'));second.resolve();await p2;});
    expect(result.current.state).toMatchObject({mapText:'fresh',actionInProgress:true});
    await act(async()=>{cb1(Defaults.MapPersistenceStrategy.Legacy,loaded('old'));first.resolve();await p1;});
    expect(result.current.state).toMatchObject({mapText:'fresh',currentId:'replacement',actionInProgress:false,currentUrl:window.location.href});
});