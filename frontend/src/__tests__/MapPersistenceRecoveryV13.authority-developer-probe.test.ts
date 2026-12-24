import {act, renderHook} from '@testing-library/react';
import {useEffect,useRef,useState} from 'react';
import {useMapPersistence} from '../components/map/hooks/useMapPersistence';
import * as Defaults from '../constants/defaults';
import {LoadMap} from '../repository/LoadMap';
import {SaveMap} from '../repository/SaveMap';
import type {MapIteration} from '../repository/OwnApiWardleyMap';
jest.mock('next/router',()=>({push:jest.fn().mockResolvedValue(true)}));
jest.mock('../hooks/useI18n',()=>({useI18n:()=>({t:(key:string)=>key})}));
jest.mock('../repository/LoadMap');jest.mock('../repository/SaveMap');
const save=jest.mocked(SaveMap),load=jest.mocked(LoadMap);
function setup(auto=false){
 return renderHook(()=>{
 const [currentId,setCurrentId]=useState('A'),[currentUrl,setCurrentUrl]=useState('stable-A');
 const [mapPersistenceStrategy,setMapPersistenceStrategy]=useState<string>(Defaults.MapPersistenceStrategy.Legacy);
 const [mapText,mutateMapText]=useState('first draft'),[mapIterations,setMapIterations]=useState<MapIteration[]>([]);
 const [currentIteration,setCurrentIteration]=useState(-1),[saveOutstanding,setSaveOutstanding]=useState(true);
 const [actionInProgress,setActionInProgress]=useState(false),[shouldLoad,setShouldLoad]=useState(auto);
 const editGeneration=useRef(0);
 const commands=useMapPersistence({currentId,currentUrl,mapPersistenceStrategy,mapText,mapIterations,currentIteration,saveOutstanding,setCurrentId,setMapPersistenceStrategy,setShouldLoad,setCurrentUrl,setSaveOutstanding,setActionInProgress,setMapIterations,setCurrentIteration,mutateMapText,editGeneration});
 const remoteLoad=useRef(commands.loadFromRemoteStorage);
 remoteLoad.current=commands.loadFromRemoteStorage;
 useEffect(()=>{if(shouldLoad)remoteLoad.current();},[shouldLoad,currentId,mapPersistenceStrategy]);
 return {commands,markMutation:()=>{editGeneration.current+=1;},commitText:(text:string)=>{mutateMapText(text);setSaveOutstanding(true);},
 navigate:(id:string)=>{setCurrentId(id);setCurrentUrl('stable-'+id);window.location.hash='#'+id;setShouldLoad(true);},
 state:{currentId,currentUrl,mapText,mapIterations,saveOutstanding,actionInProgress,shouldLoad}};
 });
}
function defer(){let resolve!:()=>void,reject!:(e:Error)=>void;const promise=new Promise<void>((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject:()=>reject(new Error('synthetic'))};}
beforeEach(()=>{save.mockReset();load.mockReset();jest.spyOn(window,'alert').mockImplementation(()=>{});window.location.hash='#A';});
afterEach(()=>{jest.restoreAllMocks();window.location.hash='';});
test('authoritative edit intent prevents save marking old visible text clean before the edit state commits',async()=>{
 const a=defer();let cb!:Parameters<typeof SaveMap>[3];save.mockImplementationOnce((_s,_m,_h,c)=>{cb=c;return a.promise;});
 const {result}=setup();let x!:Promise<void>;await act(async()=>{x=result.current.commands.saveMap();});
 await act(async()=>{result.current.markMutation();await cb('A','saved');a.resolve();await x;});
 expect(result.current.state).toMatchObject({mapText:'first draft',saveOutstanding:true,actionInProgress:false});
 await act(async()=>{result.current.commitText('newer delayed editor state');});
 expect(result.current.state).toMatchObject({mapText:'newer delayed editor state',saveOutstanding:true});
});
test('authoritative edit intent prevents remote load commit even before new editor state is rendered',async()=>{
 const a=defer();let cb!:Parameters<typeof LoadMap>[1];load.mockImplementationOnce((_s,c)=>{cb=c;return a.promise;});
 const {result}=setup();let x!:Promise<void>;await act(async()=>{x=result.current.commands.loadFromRemoteStorage();});
 await act(async()=>{result.current.markMutation();cb(Defaults.MapPersistenceStrategy.Legacy,{mapText:'old remote text',mapIterations:[],imageData:'',readOnly:false});a.resolve();await x;});
 expect(result.current.state).toMatchObject({mapText:'first draft',saveOutstanding:true,actionInProgress:false,shouldLoad:false});
 expect(window.alert).toHaveBeenCalledWith('dialogs.loadConflict');
 await act(async()=>{result.current.commitText('newer delayed editor state');});
 expect(result.current.state.mapText).toBe('newer delayed editor state');
});
test('auto-load intent only follows load/selection changes, not the staged completion tick',async()=>{
 const a=defer(),b=defer();let cb1!:Parameters<typeof LoadMap>[1],cb2!:Parameters<typeof LoadMap>[1];
 load.mockImplementationOnce((_s,c)=>{cb1=c;return a.promise;}).mockImplementationOnce((_s,c)=>{cb2=c;return b.promise;});
 const {result}=setup(true);
 expect(load).toHaveBeenCalledTimes(1);
 await act(async()=>{cb1(Defaults.MapPersistenceStrategy.Legacy,{mapText:'A remote',mapIterations:[],imageData:'',readOnly:false});a.resolve();});
 expect(load).toHaveBeenCalledTimes(1);expect(result.current.state).toMatchObject({mapText:'A remote',shouldLoad:false,actionInProgress:false});
 await act(async()=>{result.current.navigate('B');});
 expect(load.mock.calls.map(c=>c[2])).toEqual(['A','B']);
 await act(async()=>{cb2(Defaults.MapPersistenceStrategy.Legacy,{mapText:'B remote',mapIterations:[],imageData:'',readOnly:false});b.resolve();});
 expect(load).toHaveBeenCalledTimes(2);expect(result.current.state).toMatchObject({mapText:'B remote',shouldLoad:false,actionInProgress:false});
});
test('adding an iteration during save is a mutation and preserves dirty state',async()=>{
 const a=defer();let cb!:Parameters<typeof SaveMap>[3];save.mockImplementationOnce((_s,_m,_h,c)=>{cb=c;return a.promise;});
 const {result}=setup();let x!:Promise<void>;await act(async()=>{x=result.current.commands.saveMap();});
 await act(async()=>{result.current.commands.addIteration();await cb('A','saved');a.resolve();await x;});
 expect(result.current.state).toMatchObject({mapIterations:[{name:'Iteration 1',mapText:'first draft'}],saveOutstanding:true,actionInProgress:false});
});