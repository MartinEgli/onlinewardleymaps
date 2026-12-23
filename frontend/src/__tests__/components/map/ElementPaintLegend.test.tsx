import React from 'react';
import {render, screen} from '@testing-library/react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ElementPaintLegend} from '../../../components/map/ElementPaintLegend';
import {describeElementPaint} from '../../../presentation/elementPaintLegend';
import {UnifiedConverter} from '../../../conversion/UnifiedConverter';
import {Plain, Presentation} from '../../../constants/mapstyles';
import {componentPaint, linkPaint} from '../../../presentation/elementPaint';
import ComponentSymbol from '../../../components/symbols/ComponentSymbol';
import LinkSymbol from '../../../components/symbols/LinkSymbol';
import {featureSwitches} from '../../../constants/featureswitches';
import type {ElementPaint} from '../../../types/base';

const unpainted = 'title Colour review\ncomponent Service [0.8,0.2]\ncomponent Storage [0.3,0.7]\nService->Storage';
const directives =
    '\npaint component "Service" fill #123\npaint component "Service" stroke #456789\npaint component "Service" fill #abc\npaint link "Service" "Storage" stroke #111\npaint link "Service" "Storage" stroke #234567';
const parse = (text: string) => new UnifiedConverter(featureSwitches).parse(text);
const paints = parse(unpainted + directives).presentation.elementPaint!;

describe('accessible element paint legend (#98)', () => {
    test('effective fields and directional identity are described by name, with last-field precedence', () => {
        const before = JSON.stringify(paints);
        expect(describeElementPaint(paints)).toBe(
            'Configured presentation-only paint overrides. Component "Service": fill #abc, stroke #456789. Link from "Service" to "Storage": stroke #234567. Only matching rendered elements are affected.',
        );
        expect(JSON.stringify(paints)).toBe(before);
        expect(describeElementPaint([])).toBeNull();
    });
    test('names with markup, arrows and newlines remain literal, and directional pairs do not collide', () => {
        const special: ElementPaint[] = [
            {kind: 'component', name: '<Private>\nLabel', fill: '#abc'},
            {kind: 'link', start: 'A->B', end: 'C', stroke: '#111'},
            {kind: 'link', start: 'A', end: 'B->C', stroke: '#222'},
        ];
        const {container} = render(
            <svg>
                <ElementPaintLegend paints={special} />
            </svg>,
        );
        const legend = screen.getByRole('img', {name: 'Custom element paint'});
        expect(legend).toHaveAccessibleDescription(expect.stringContaining('Component "<Private>\\nLabel": fill #abc.'));
        expect(legend).toHaveAccessibleDescription(
            expect.stringContaining('Link from "A->B" to "C": stroke #111. Link from "A" to "B->C": stroke #222.'),
        );
        expect(container.querySelector('Private')).toBeNull();
        expect(legend.querySelectorAll('rect,circle,path,line,text')).toHaveLength(0);
    });
    test('ordinary maps have no new painted or accessible legend elements', () => {
        const {container} = render(
            <svg>
                <ElementPaintLegend paints={parse(unpainted).presentation.elementPaint} />
            </svg>,
        );
        expect(container.querySelector('desc')).toBeNull();
        expect(screen.queryByRole('img', {name: 'Custom element paint'})).not.toBeInTheDocument();
    });
    test.each([Plain, Presentation])(
        'SVG export in theme $className retains actual paint and text equivalent without geometry changes',
        theme => {
            const original = parse(unpainted),
                painted = parse(unpainted + directives);
            expect(painted.components).toEqual(original.components);
            expect(painted.links).toEqual(original.links);
            const draw = (override: ElementPaint[] | undefined) =>
                renderToStaticMarkup(
                    <svg>
                        <ElementPaintLegend paints={override} />
                        <ComponentSymbol id="service" styles={componentPaint(theme.component, override ?? [], 'Service')} cx="20" cy="30" />
                        <LinkSymbol x1={20} x2={40} y1={30} y2={60} styles={linkPaint(theme.link, override ?? [], 'Service', 'Storage')} />
                    </svg>,
                );
            const prior = draw(undefined),
                after = draw(paints);
            expect(prior).not.toContain('Custom element paint');
            expect(after).toContain('Custom element paint');
            expect(after).toContain('fill="#abc"');
            expect(after).toContain('stroke="#456789"');
            expect(after).toContain('stroke="#234567"');
            const container = document.createElement('div');
            container.innerHTML = after;
            const description = container.querySelector('[role="img"]')!;
            expect(description.getAttribute('aria-describedby')).toBe(description.querySelector('desc')?.id);
            expect(description.querySelector('desc')?.textContent).toBe(describeElementPaint(paints));
            const geometry = (svg: string) => {
                const div = document.createElement('div');
                div.innerHTML = svg;
                return [...div.querySelectorAll('circle,line')].map(e => [
                    e.tagName,
                    ...['cx', 'cy', 'r', 'x1', 'x2', 'y1', 'y2'].map(k => e.getAttribute(k)),
                ]);
            };
            expect(geometry(after)).toEqual(geometry(prior));
        },
    );
});
