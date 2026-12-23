import {strict as assert} from 'node:assert';
import {UnifiedConverter} from '../conversion/UnifiedConverter';
import {IProvideFeatureSwitches} from '../types/base';

const parse = (text: string) => new UnifiedConverter({enableNewPipelines: false} as IProvideFeatureSwitches).parse(text);
const base = 'component Checkout [0.8, 0.2]\ncomponent Payment [0.5, 0.6]\nCheckout->Payment\nstyle plain\n';

describe('Element paint presentation metadata', () => {
    test('old maps are unchanged; paint does not modify nodes or links', () => {
        const original = parse(base);
        const painted = parse(base + 'paint component "Checkout" fill #abc stroke #123456\npaint link "Checkout" "Payment" stroke #654321');
        assert.deepEqual(painted.components, original.components);
        assert.deepEqual(painted.links, original.links);
        assert.deepEqual(painted.presentation.elementPaint, [
            {kind: 'component', name: 'Checkout', fill: '#abc', stroke: '#123456'},
            {kind: 'link', start: 'Checkout', end: 'Payment', stroke: '#654321'},
        ]);
        assert.equal(painted.errors.length, original.errors.length);
        assert.equal(original.presentation.elementPaint, undefined);
    });
    test('rejects arbitrary CSS/URL injections and preserves domain data', () => {
        const original = parse(base);
        const painted = parse(base + 'paint component "Checkout" fill url(https://example.invalid/x)\npaint link "Checkout" "Payment" stroke red;stroke:black');
        assert.deepEqual(painted.components, original.components);
        assert.deepEqual(painted.links, original.links);
        assert.equal(painted.presentation.elementPaint, undefined);
        assert.equal(painted.errors.length, original.errors.length + 2);
    });
});

import {componentPaint, linkPaint} from '../presentation/elementPaint';
import {Plain, Dark} from '../constants/mapstyles';
import {MapElements} from '../processing/MapElements';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ComponentSymbol from '../components/symbols/ComponentSymbol';
import LinkSymbol from '../components/symbols/LinkSymbol';

describe('Element paint rendering', () => {
    const text = base + 'paint component "Checkout" fill #abc stroke #123456\npaint component "Checkout" fill #abcdef\npaint link "Checkout" "Payment" stroke #654321';
    const map = parse(text);
    const mapElements = new MapElements(map);
    test('explicit paint wins per field while untouched elements retain either theme', () => {
        for (const theme of [Plain, Dark]) {
            const original = {...theme.component};
            const style = componentPaint(theme.component, mapElements.elementPaint, 'Checkout');
            assert.equal(style.fill, '#abcdef');
            assert.equal(style.stroke, '#123456');
            assert.equal(style.evolved, theme.component.evolved);
            assert.deepEqual(theme.component, original);
            assert.equal(componentPaint(theme.component, mapElements.elementPaint, 'Payment'), theme.component);
            assert.equal(linkPaint(theme.link, mapElements.elementPaint, 'Payment', 'Checkout'), theme.link);
        }
    });
    test('actual SVG symbol output contains the chosen component and directed link colours', () => {
        const style = componentPaint(Plain.component, mapElements.elementPaint, 'Checkout');
        const svg = renderToStaticMarkup(React.createElement(ComponentSymbol, {id: 'painted', styles: style, cx: '20', cy: '30'}));
        assert.match(svg, /fill="#abcdef"/);
        assert.match(svg, /stroke="#123456"/);
        assert.match(svg, /cx="20"/);
        assert.match(svg, /cy="30"/);
        const link = renderToStaticMarkup(React.createElement(LinkSymbol, {x1: 20, x2: 40, y1: 30, y2: 60, styles: linkPaint(Plain.link, mapElements.elementPaint, 'Checkout', 'Payment')}));
        assert.match(link, /stroke="#654321"/);
        assert.match(link, /x1="20" y1="30" x2="40" y2="60"/);
    });
    test('invalid syntax reports the exact line and never crashes on a raw control character', () => {
        const malformed = parse(base + 'paint component "A\tB" fill #123\npaint component "Checkout" fill #abc fill #def\n');
        assert.equal(malformed.errors.length, parse(base).errors.length + 2);
        assert.equal(malformed.presentation.elementPaint, undefined);
        assert.equal(malformed.errors[malformed.errors.length - 1].line, 6);
    });
});
