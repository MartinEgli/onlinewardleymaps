import {act, renderHook} from '@testing-library/react';
import {useState} from 'react';
import {useMapPersistence} from '../components/map/hooks/useMapPersistence';
import * as Defaults from '../constants/defaults';
import {LoadMap} from '../repository/LoadMap';
import {SaveMap} from '../repository/SaveMap';
import type {MapIteration} from '../repository/OwnApiWardleyMap';
jest.mock('next/router',()=>({push:jest.fn().mockResolvedValue(true)}));
jest.mock('../hooks/useI18n',()=>({useI18n:()=>({t:(key:string)=>key})}));
jest.mock('../repository/LoadMap');jest.mock('../repository/SaveMap');
const save=jest.mocked(SaveMap),load=jest.mocked(LoadMap);
function setup(initialId='A'){
 return renderHook(()=>{
 const [currentId,setCurrentId]=useState(initialId),[currentUrl,setCurrentUrl]=useState('stable-A');
 const [mapPersistenceStrategy,setMapPersistenceStrategy]=useState<string>(Defaults.MapPersistenceStrategy.Legacy);
 const [mapText,mutateMapText]=useState('first draft'),[mapIterations,setMapIterations]=useState<MapIteration[]>([]);
 const [currentIteration,setCurrentIteration]=useState(-1),[saveOutstanding,setSaveOutstanding]=useState(true);
 const [actionInProgress,setActionInProgress]=useState(false),[shouldLoad,setShouldLoad]=useState(false);
 const commands=useMapPersistence({currentId,currentUrl,mapPersistenceStrategy,mapText,mapIterations,currentIteration,saveOutstanding,setCurrentId,setMapPersistenceStrategy,setShouldLoad,setCurrentUrl,setSaveOutstanding,setActionInProgress,setMapIterations,setCurrentIteration,mutateMapText});
 return {commands,navigate:(id:string,url:string)=>{setCurrentId(id);setCurrentUrl(url);window.location.hash='#'+id;},edit:(text:string)=>{mutateMapText(text);setSaveOutstanding(true);},state:{currentId,currentUrl,mapText,saveOutstanding,actionInProgress}};
 });
}
function defer(){let resolve!:()=>void,reject!:(e:Error)=>void; const promise=new Promise<void>((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject:()=>reject(new Error('synthetic'))};}
beforeEach(()=>{save.mockReset();load.mockReset();jest.spyOn(window,'alert').mockImplementation(()=>{});window.location.hash='#A';});
afterEach(()=>{jest.restoreAllMocks();window.location.hash='';});
test('A to B to A navigation is not a duplicate of abandoned older A load',async()=>{
 const a=defer(),b=defer();let cb1!:Parameters<typeof LoadMap>[1],cb2!:Parameters<typeof LoadMap>[1];
 load.mockImplementationOnce((_s,c)=>{cb1=c;return a.promise;}).mockImplementationOnce((_s,c)=>{cb2=c;return b.promise;});
 const {result}=setup();let x!:Promise<void>,y!:Promise<void>;
 await act(async()=>{x=result.current.commands.loadFromRemoteStorage();});
 await act(async()=>{result.current.navigate('B','stable-B');});
 await act(async()=>{result.current.navigate('A','stable-A-reselected');});
 await act(async()=>{y=result.current.commands.loadFromRemoteStorage();});
 await act(async()=>{cb1(Defaults.MapPersistenceStrategy.Legacy,{mapText:'old A result',mapIterations:[],imageData:'',readOnly:false});a.resolve();await x;});
 const requests=load.mock.calls.map(c=>c[2]);
 if(cb2)await act(async()=>{cb2(Defaults.MapPersistenceStrategy.Legacy,{mapText:'fresh A result',mapIterations:[],imageData:'',readOnly:false});b.resolve();await y;});
 else await act(async()=>{await y;});
 expect(requests).toEqual(['A','A']);expect(result.current.state).toMatchObject({currentId:'A',mapText:'fresh A result',actionInProgress:false});
});
test('edit and successful save completion in same React act must preserve dirty newer edit',async()=>{
 const a=defer();let cb!:Parameters<typeof SaveMap>[3];save.mockImplementationOnce((_s,_m,_h,c)=>{cb=c;return a.promise;});
 const {result}=setup();let x!:Promise<void>;await act(async()=>{x=result.current.commands.saveMap();});
 await act(async()=>{result.current.edit('new unsaved edit');await cb('A','saved');a.resolve();await x;});
 expect(result.current.state).toMatchObject({currentId:'A',mapText:'new unsaved edit',saveOutstanding:true,actionInProgress:false});
});
test('edit and load completion in same React act must preserve newer editor text',async()=>{
 const a=defer();let cb!:Parameters<typeof LoadMap>[1];load.mockImplementationOnce((_s,c)=>{cb=c;return a.promise;});
 const {result}=setup();let x!:Promise<void>;await act(async()=>{x=result.current.commands.loadFromRemoteStorage();});
 await act(async()=>{result.current.edit('new unsaved edit');cb(Defaults.MapPersistenceStrategy.Legacy,{mapText:'old remote text',mapIterations:[],imageData:'',readOnly:false});a.resolve();await x;});
 expect(result.current.state).toMatchObject({mapText:'new unsaved edit',saveOutstanding:true,actionInProgress:false});
});
