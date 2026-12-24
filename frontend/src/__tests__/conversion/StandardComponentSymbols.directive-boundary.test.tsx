import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ComponentSelectionProvider} from '../../components/ComponentSelectionContext';
import {EditingProvider} from '../../components/EditingContext';
import {FeatureSwitchesProvider} from '../../components/FeatureSwitchesContext';
import {ComponentLinkHighlightProvider} from '../../components/contexts/ComponentLinkHighlightContext';
import {ComponentRenderer} from '../../components/map/renderers/ComponentRenderer';
import {LinkRenderer} from '../../components/map/renderers/LinkRenderer';
import {processLinks} from '../../utils/mapProcessing';
import {Plain, Presentation} from '../../constants/mapstyles';
import type {MapTheme} from '../../types/map/styles';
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
function render(source:string,theme:MapTheme=Plain){
 const map=parse(source), mapElements=new MapElements(map), mutateMapText=jest.fn();
 const common={mapElements,mapDimensions:{width:1000,height:700},mapStyleDefs:theme,mapText:source,mutateMapText,scaleFactor:1,setHighlightLine:jest.fn()};
 const links=processLinks(map.links.map(link=>({...link,line:link.line??-1,flow:link.flow??false,flowValue:link.flowValue??'',future:link.future??false,past:link.past??false,context:link.context??''})),mapElements,[],false);
 const markup=renderToStaticMarkup(<FeatureSwitchesProvider value={flags}><ComponentSelectionProvider><ComponentLinkHighlightProvider><EditingProvider><svg><LinkRenderer {...common} links={links} mapElementsClicked={[]} evolutionOffsets={{custom:0.25,product:0.5,commodity:0.75}}/><ComponentRenderer {...common} clicked={jest.fn()} enableAccelerators={false} mapAccelerators={[]}/></svg></EditingProvider></ComponentLinkHighlightProvider></ComponentSelectionProvider></FeatureSwitchesProvider>);
 const svg=new DOMParser().parseFromString(markup,'image/svg+xml');
 expect(svg.getElementsByTagName('parsererror')).toHaveLength(0);
 expect(mutateMapText).not.toHaveBeenCalled();
 return {map,svg};
}
describe('explicit quoted symbol syntax cannot fall through to native dependencies',()=>{
 test.each([
  'symbol component "A" data extra->B',
  'symbol component "A" unknown->B',
  'symbol component "A" data extra+>B',
 ])('quoted directive with malformed operator tail receives symbol diagnostic, no metadata or phantom edge: %s',directive=>{
  const {map,svg}=render(base+'\r\n'+directive);
  expect(map.errors).toEqual(expect.arrayContaining([{line:3,name:expect.stringMatching(/^Invalid symbol directive on source line 4:/)}]));
  expect(map.links).toEqual(parse(base).links);
  expect(symbols(map)).toHaveLength(0);
  expect(svg.querySelectorAll('[data-wardley-symbol]')).toHaveLength(0);
 });
 test.each(['symbol component A->B','"symbol component A"->B','symbol component A->B; symbol component "A" data',"symbol component A+'symbol component data'>B"])('known historical native dependency remains valid: %s',line=>{
  const text='component symbol component A [0.8,0.2]\ncomponent B [0.4,0.6]\n'+line;
  const map=parse(text);
  expect(map.errors).toEqual([]);expect(symbols(map)).toHaveLength(0);expect(map.links).toHaveLength(1);
  expect(map.links[0]).toMatchObject({start:'symbol component A',end:'B'});
 });
 test('explicit non-Plain source style diagnoses and does not apply Standard symbol',()=>{
  const source='style presentation\r\n'+base+'\r\nsymbol component "A" data';
  const {map,svg}=render(source,Presentation);
  expect(map.presentation.style).toBe('presentation');
  expect(map.errors).toEqual(expect.arrayContaining([{line:4,name:expect.stringMatching(/symbol.*line 5/i)}]));
  expect(symbols(map)).toHaveLength(0);expect(svg.querySelectorAll('[data-wardley-symbol]')).toHaveLength(0);
  expect(svg.querySelectorAll('[aria-label="Standard symbol legend"]')).toHaveLength(0);
 });
 test('forced non-Plain rendering override suppresses marker and legend without changing valid source metadata',()=>{
  const source='style plain\r\n'+base+'\r\nsymbol component "A" data';
  const standard=render(source,Plain),override=render(source,Presentation);
  expect(standard.map.errors).toEqual([]);expect(symbols(standard.map)).toEqual([{name:'A',symbol:'data'}]);
  expect(standard.svg.querySelectorAll('[data-wardley-symbol="data"]')).toHaveLength(1);
  expect(override.map.errors).toEqual([]);expect(symbols(override.map)).toEqual(symbols(standard.map));
  expect(override.map.links).toEqual(standard.map.links);
  expect(override.svg.querySelectorAll('[data-wardley-symbol]')).toHaveLength(0);
  expect(override.svg.querySelectorAll('[aria-label="Standard symbol legend"]')).toHaveLength(0);
 });
});
