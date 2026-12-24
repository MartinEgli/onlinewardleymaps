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
describe('optional standard Data and Knowledge component symbols',()=>{
 test('stable decoded selectors, actual source rows, and no semantic drift',()=>{
  const source=['component "A { }" [0.8,0.2]','symbol component "A { }" data','component "B \\"quoted\\"" [0.4,0.6]','symbol component "B \\"quoted\\"" knowledge // comment','"A { }"->"B \\"quoted\\""'].join('\r\n');
  const m=parse(source), before=parse(source.split('\r\n').map((l,i)=>[1,3].includes(i)?'':l).join('\r\n'));
  expect(m.errors).toEqual([]);
  expect(symbols(m)).toEqual([{name:'A { }',symbol:'data'},{name:'B "quoted"',symbol:'knowledge'}]);
  expect(m.components.map(c=>[c.name,c.line,c.visibility,c.maturity,c.label])).toEqual(before.components.map(c=>[c.name,c.line,c.visibility,c.maturity,c.label]));
  expect(m.links).toEqual(before.links);
 });
 test('exact case selection cannot leak to a different valid node',()=>{
  const m=parse('component A [0.8,0.2]\ncomponent a [0.3,0.6]\nA->a\nsymbol component "a" knowledge');
  expect(m.errors).toEqual([]);expect(symbols(m)).toEqual([{name:'a',symbol:'knowledge'}]);
  expect(m.components.map(c=>c.name)).toEqual(['A','a']);expect(m.links).toHaveLength(1);
 });
 test.each([
  'symbol component "A" unknown',
  'symbol component A data',
  'symbol component "A"',
  'symbol component "A" data extra',
  'symbol component "A" https://example.invalid/icon.svg',
  'symbol component "A" <script>',
  'symbol component "Missing" data',
  'symbol component "a" data',
 ])('explicit invalid directive has physical symbol diagnostic and no phantom link: %s',directive=>{
  const m=parse('/* comment\r\ncontinued */\r\n'+base+'\r\n'+directive);
  expect(m.errors).toEqual(expect.arrayContaining([{line:5,name:expect.stringMatching(/symbol.*line 6/i)}]));
  expect(m.links).toHaveLength(1);expect(symbols(m)).toHaveLength(0);
 });
 test.each([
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
 ])('conflicting or unsupported target diagnoses symbol rather than choosing arbitrarily',(source,directive)=>{
  const text=source+'\n'+directive,m=parse(text);
  const human=text.split('\n').length;
  expect(m.errors).toEqual(expect.arrayContaining([{line:human-1,name:expect.stringMatching(/symbol.*line/i)}]));
 });
 test.each([
   'symbol component A->B',
   '"symbol component A"->B',
   'symbol component A->B; symbol component "A" data',
   "symbol component A+'symbol component data'>B",
 ])('historical dependency name and context remain ordinary: %s',line=>{
  const m=parse('component symbol component A [0.8,0.2]\ncomponent B [0.4,0.6]\n'+line);
  expect(m.errors).toEqual([]);expect(symbols(m)).toHaveLength(0);expect(m.links).toHaveLength(1);
  expect(m.links[0]).toMatchObject({start:'symbol component A',end:'B'});
 });
 test('real Standard SVG shows both native fills with accessible alternatives and unchanged edge geometry',()=>{
  const {svg:old}=render(base);const {map,svg}=render(base+'\nsymbol component "A" data\nsymbol component "B" knowledge');
  expect(map.errors).toEqual([]);
  for(const [id,fill,label] of [['data','#333','Data'],['knowledge','#B3B3B3','Knowledge']]){
    const group=svg.querySelector('[data-wardley-symbol="'+id+'"]');
    expect(group).not.toBeNull();
    const shape=group?.matches('circle,ellipse')?group:group?.querySelector('circle,ellipse');
    expect(shape?.getAttribute('fill')?.toLowerCase()).toBe(fill.toLowerCase());
    expect(group?.getAttribute('aria-label')??group?.querySelector('title')?.textContent).toContain(label);
    expect(group?.querySelectorAll('script,image,foreignObject')).toHaveLength(0);
  }
  const coords=(x:Document)=>Array.from(x.querySelectorAll('#links line')).map(l=>['x1','y1','x2','y2'].map(a=>l.getAttribute(a)));
  expect(coords(svg)).toEqual(coords(old));expect(coords(svg).length).toBeGreaterThan(0);
  expect(old.querySelectorAll('[data-wardley-symbol]')).toHaveLength(0);
 });
 test('actual source-line position updater retains symbol selector and unrelated source rows',()=>{
  const source=base+'\r\nsymbol component "A" data';
  const m=parse(source);expect(m.errors).toEqual([]);expect(symbols(m)).toEqual([{name:'A',symbol:'data'}]);
  let moved='';new ModernLineNumberPositionUpdater('component',source,s=>moved=s,[ModernExistingCoordsMatcher]).update({param1:0.7,param2:0.3},'A',m.components[0].line!);
  expect(moved.split('\r\n').slice(1)).toEqual(source.split('\r\n').slice(1));
  const next=parse(moved);expect(next.errors).toEqual([]);expect(symbols(next)).toEqual(symbols(m));expect(next.components[0]).toMatchObject({visibility:0.7,maturity:0.3,line:1});expect(next.links).toEqual(m.links);
 });
 test('no-icon source and comments do not introduce any new symbol metadata',()=>{
  const m=parse(base+'\r\n// symbol component "A" data');expect(m.errors).toEqual([]);expect(symbols(m)).toHaveLength(0);
 });
});
