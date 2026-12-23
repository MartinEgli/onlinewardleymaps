import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ComponentSelectionProvider} from '../../components/ComponentSelectionContext';
import {EditingProvider} from '../../components/EditingContext';
import {FeatureSwitchesProvider} from '../../components/FeatureSwitchesContext';
import {ComponentLinkHighlightProvider} from '../../components/contexts/ComponentLinkHighlightContext';
import MapPipelines from '../../components/map/MapPipelines';
import {ComponentRenderer} from '../../components/map/renderers/ComponentRenderer';
import {LinkRenderer} from '../../components/map/renderers/LinkRenderer';
import {processLinks} from '../../utils/mapProcessing';
import {Plain} from '../../constants/mapstyles';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {MapElements} from '../../processing/MapElements';
import {IProvideFeatureSwitches} from '../../types/base';
import ModernLineNumberPositionUpdater from '../../components/map/positionUpdaters/ModernLineNumberPositionUpdater';
import {ModernExistingCoordsMatcher} from '../../components/map/positionUpdaters/ModernExistingCoordsMatcher';
jest.mock('../../components/map/ContextMenuProvider', () => ({useContextMenu:()=>({showContextMenu:jest.fn(),hideContextMenu:jest.fn()})}));
jest.mock('../../hooks/useI18n',()=>({useI18n:()=>({t:(key:string)=>key,originalT:(key:string)=>key})}));
const switches={enableNewPipelines:true} as IProvideFeatureSwitches;
const parse=(source:string)=>new UnifiedConverter(switches).parse(source);
const lines=[
 'component "A { }" [0.8,0.4]',
 'note Example } [0.3,0.4]',
 'pipeline "A { }" [0.2,0.8]',
 '{ // opening { in comment',
 '  component "Member } { \\"quoted\\"" [0.3] label [9,16]',
 '  component Stable [0.7]',
 '  note "Member label }" [0.2,0.4]',
 '} // closing } in comment',
 'component B [0.4,0.8]',
 '"A { }"->B',
];
test.each(['\n','\r\n'])('literal braces and comments preserve physical lines and actual pipeline membership',newline=>{
 const source=lines.join(newline), map=parse(source);
 expect(map.errors).toEqual([]);
 expect(map.components.map(c=>[c.name,c.line])).toEqual([['A { }',1],['B',9]]);
 expect(map.pipelines).toHaveLength(1);
 expect(map.pipelines[0].name).toBe('A { }');
 expect(map.pipelines[0].components.map(c=>[c.name,c.line])).toEqual([['Member } { "quoted"',5],['Stable',6]]);
 expect(map.links).toHaveLength(1);
 expect(map.notes).toHaveLength(2);
});
test.each([
 ['component A [0.8,0.4]\n}\ncomponent B [0.4,0.8]',2],
 ['pipeline A\n{\ncomponent Member [0.3]\ncomponent B [0.4,0.8]',2],
 ['pipeline A {\ncomponent B [0.4,0.8]\n}',1],
 ['pipeline A\n{bad\ncomponent B [0.4,0.8]\n}',2],
 ['pipeline A\n{\n}component A [0.1,0.2]\ncomponent B [0.4,0.8]\n}',3],
 ['{\ncomponent B [0.4,0.8]\n}',1],
 ['pipeline A\n{\n{\ncomponent B [0.4,0.8]\n}\n}',3],
 ['pipeline\tA\n{\ncomponent B [0.4,0.8]\n}',2],
])('malformed structure diagnosed without silent absorption or line shift',(source,errorLine)=>{
 const m=parse(source);
 expect(m.errors.some(e=>e.line===errorLine-1 && e.name.includes(`line ${errorLine}`))).toBe(true);
 const b=m.components.find(c=>c.name==='B');
 expect(b?.line).toBe(source.split('\n').findIndex(l=>l.startsWith('component B'))+1);
 expect(m.pipelines.flatMap(p=>p.components).map(c=>c.name)).not.toContain('B');
});
test('pipeline without a block cannot claim a later block belonging to unrelated source',()=>{
 const source='pipeline A [0.2,0.8]\ncomponent B [0.4,0.8]\n{\ncomponent Other [0.3]\n}';
 const m=parse(source);
 expect(m.errors.some(e=>e.line===2 && e.name.includes(`line 3`))).toBe(true);
 expect(m.pipelines[0].components).toEqual([]);
 expect(m.components.find(c=>c.name==='B')?.line).toBe(2);
});
test('actual renderer retains literal names and positions and line-number mutation targets B',()=>{
 const source=lines.join('\r\n'), map=parse(source);
 expect(map.errors).toEqual([]);
 const b=map.components.find(c=>c.name==='B')!;
 const mutate=jest.fn();
 const updater=new ModernLineNumberPositionUpdater('component',source,mutate,[ModernExistingCoordsMatcher]);
 updater.update({param1:0.6,param2:0.7},b.name,b.line!);
 const changed=mutate.mock.calls[0][0] as string;
 expect(changed.split('\r\n').filter((line,i)=>i!==8)).toEqual(source.split('\r\n').filter((line,i)=>i!==8));
 const reparsed=parse(changed);
 expect(reparsed.errors).toEqual([]);
 expect(reparsed.components.find(c=>c.name==='B')).toMatchObject({visibility:0.6,maturity:0.7,line:9});
 const mapElements=new MapElements(map), common={mapElements,mapDimensions:{width:1000,height:700},mapStyleDefs:Plain,mapText:source,mutateMapText:jest.fn(),scaleFactor:1,setHighlightLine:jest.fn()};
 const links=processLinks(map.links.map(link=>({...link,line:link.line??-1,flow:link.flow??false,flowValue:link.flowValue??'',future:link.future??false,past:link.past??false,context:link.context??''})),mapElements,[],false);
 expect(links.flatMap(group=>group.links)).toHaveLength(1);
 const markup=renderToStaticMarkup(<FeatureSwitchesProvider value={switches}><ComponentSelectionProvider><ComponentLinkHighlightProvider><EditingProvider><svg><LinkRenderer {...common} links={links} mapElementsClicked={[]} evolutionOffsets={{custom:0.25,product:0.5,commodity:0.75}}/><MapPipelines {...common}/><ComponentRenderer {...common} clicked={jest.fn()} enableAccelerators={false} mapAccelerators={[]}/></svg></EditingProvider></ComponentLinkHighlightProvider></ComponentSelectionProvider></FeatureSwitchesProvider>);
 const svg=new DOMParser().parseFromString(markup,'image/svg+xml');
 expect(svg.getElementsByTagName('parsererror')).toHaveLength(0);
 expect(svg.querySelectorAll('#links line').length).toBeGreaterThan(0);
 expect(svg.documentElement.textContent).toContain('A { }');
 expect(svg.documentElement.textContent).toContain('Member } { "quoted"');
});
