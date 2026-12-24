import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ComponentSelectionProvider} from '../../components/ComponentSelectionContext';
import {EditingProvider} from '../../components/EditingContext';
import {FeatureSwitchesProvider} from '../../components/FeatureSwitchesContext';
import {ComponentLinkHighlightProvider} from '../../components/contexts/ComponentLinkHighlightContext';
import {ComponentRenderer} from '../../components/map/renderers/ComponentRenderer';
import {LinkRenderer} from '../../components/map/renderers/LinkRenderer';
import {processLinks} from '../../utils/mapProcessing';
import {Plain} from '../../constants/mapstyles';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {MapElements} from '../../processing/MapElements';
import {featureSwitches} from '../../constants/featureswitches';
import ModernLineNumberPositionUpdater from '../../components/map/positionUpdaters/ModernLineNumberPositionUpdater';
import {ModernExistingCoordsMatcher} from '../../components/map/positionUpdaters/ModernExistingCoordsMatcher';
jest.mock('../../components/map/ContextMenuProvider',()=>({useContextMenu:()=>({showContextMenu:jest.fn(),hideContextMenu:jest.fn()})}));
jest.mock('../../hooks/useI18n',()=>({useI18n:()=>({t:(key:string)=>key,originalT:(key:string)=>key})}));
const flags={...featureSwitches,enableNewPipelines:true};
const parse=(s:string)=>new UnifiedConverter(flags).parse(s);
type SymbolMeta={name:string;symbol:'data'|'knowledge'};
const symbols=(m:ReturnType<typeof parse>)=>(m.presentation as {componentSymbols?:SymbolMeta[]}).componentSymbols??[];
const base='component A [0.8,0.2]\r\ncomponent B [0.4,0.6]\r\nA->B';
function render(source:string){
 const map=parse(source), mapElements=new MapElements(map), mutateMapText=jest.fn();
 const common={mapElements,mapDimensions:{width:1000,height:700},mapStyleDefs:Plain,mapText:source,mutateMapText,scaleFactor:1,setHighlightLine:jest.fn()};
 const links=processLinks(map.links.map(link=>({...link,line:link.line??-1,flow:link.flow??false,flowValue:link.flowValue??'',future:link.future??false,past:link.past??false,context:link.context??''})),mapElements,[],false);
 const markup=renderToStaticMarkup(<FeatureSwitchesProvider value={flags}><ComponentSelectionProvider><ComponentLinkHighlightProvider><EditingProvider><svg><LinkRenderer {...common} links={links} mapElementsClicked={[]} evolutionOffsets={{custom:0.25,product:0.5,commodity:0.75}}/><ComponentRenderer {...common} clicked={jest.fn()} enableAccelerators={false} mapAccelerators={[]}/></svg></EditingProvider></ComponentLinkHighlightProvider></ComponentSelectionProvider></FeatureSwitchesProvider>);
 const svg=new DOMParser().parseFromString(markup,'image/svg+xml');
 expect(svg.getElementsByTagName('parsererror')).toHaveLength(0);
 expect(mutateMapText).not.toHaveBeenCalled();
 return {map,svg};
}
describe('standard component symbol reject-all and visual identity constraints',()=>{
 const invalidCases=[
  [base+'\nsymbol component "A" data','symbol component "A" data'],
  [base+'\nsymbol component "A" data','symbol component "A" knowledge'],
  [base+'\ncomponent A [0.6,0.3]','symbol component "A" data'],
  ['anchor A [0.8,0.2]','symbol component "A" data'],
  ['submap A [0.8,0.2]','symbol component "A" data'],
  ['component A [0.8,0.2] (market)','symbol component "A" data'],
  ['component A [0.8,0.2]\npipeline A [0.2,0.8]\n{\ncomponent Member [0.4]\n}','symbol component "Member" data'],
  ['component A [0.8,0.2]\npipeline A [0.2,0.8]','symbol component "A" data'],
  ['component A [0.8,0.2]\nevolve A->Future 0.9','symbol component "Future" data'],
  [base+'\nevolve A 0.9','symbol component "A" data'],
  [base+'\npaint component "A" fill #123','symbol component "A" data'],
  [base,'symbol component "Missing" data'],
  [base,'symbol component "A" <script>'],
 ];
 test.each(invalidCases)('invalid or conflicting selector emits diagnostic, discards all conflicting metadata and renders no marker',(source,directive)=>{
  const text=source+'\n'+directive,{map,svg}=render(text);
  const row=text.split('\n').length;
  expect(map.errors).toEqual(expect.arrayContaining([{line:row-1,name:expect.stringMatching(/symbol.*line/i)}]));
  expect(symbols(map)).toHaveLength(0);
  expect(svg.querySelectorAll('[data-wardley-symbol]')).toHaveLength(0);
 });
 test('rejects both conflicting declarations while keeping independent valid selector',()=>{
  const text=base+'\nsymbol component "A" data\nsymbol component "A" knowledge\nsymbol component "B" knowledge';
  const {map,svg}=render(text);
  expect(map.errors).toEqual(expect.arrayContaining([{line:4,name:expect.stringMatching(/symbol.*line/i)}]));
  expect(symbols(map)).toEqual([{name:'B',symbol:'knowledge'}]);
  expect(svg.querySelectorAll('[data-wardley-symbol="data"]')).toHaveLength(0);
  expect(svg.querySelectorAll('[data-wardley-symbol="knowledge"]')).toHaveLength(1);
 });
 test('real Standard symbols stay on the correct named groups at exactly the ordinary centers and size',()=>{
  const normal=render(base),marked=render(base+'\nsymbol component "A" data\nsymbol component "B" knowledge');
  expect(marked.map.errors).toEqual([]);
  for(const [name,kind] of [['A','data'],['B','knowledge']]){
   const oldNode=normal.map.components.find(c=>c.name===name)!;
   const nextNode=marked.map.components.find(c=>c.name===name)!;
   expect([nextNode.id,nextNode.visibility,nextNode.maturity,nextNode.label]).toEqual([oldNode.id,oldNode.visibility,oldNode.maturity,oldNode.label]);
   const ordinary=normal.svg.getElementById('element_circle_'+oldNode.id);
   const marker=marked.svg.querySelector('[data-wardley-symbol="'+kind+'"]');
   expect(ordinary).not.toBeNull();expect(marker).not.toBeNull();
   const actual=marker?.matches('circle,ellipse')?marker:marker?.querySelector('circle,ellipse');
   expect(actual).not.toBeNull();
   const owner=(e:Element|null|undefined)=>e?.closest('[id^="modern_movable_"]');
   expect(owner(actual)?.id).toBe(owner(ordinary)?.id);
   expect(owner(actual)?.id).toBeTruthy();
   expect(owner(actual)?.getAttribute('transform')).toBe(owner(ordinary)?.getAttribute('transform'));
   const n=(e:Element|null|undefined,a:string)=>Number(e?.getAttribute(a)??0);
   expect([n(actual,'cx'),n(actual,'cy')]).toEqual([n(ordinary,'cx'),n(ordinary,'cy')]);
   const r=n(ordinary,'r');expect(r).toBeGreaterThan(0);
   if(actual?.localName==='ellipse'){expect([n(actual,'rx'),n(actual,'ry')]).toEqual([r,r]);}
   else {expect(actual?.localName).toBe('circle');expect(n(actual,'r')).toBe(r);}
   const oldLabel=normal.svg.getElementById(oldNode.id+'-text'),newLabel=marked.svg.getElementById(nextNode.id+'-text');
   expect(oldLabel?.textContent).toBe(name);expect(newLabel?.outerHTML).toBe(oldLabel?.outerHTML);
  }
  const coords=(x:Document)=>Array.from(x.querySelectorAll('#links line')).map(l=>['x1','y1','x2','y2'].map(a=>l.getAttribute(a)));
  expect(coords(marked.svg)).toEqual(coords(normal.svg));
 });
});
