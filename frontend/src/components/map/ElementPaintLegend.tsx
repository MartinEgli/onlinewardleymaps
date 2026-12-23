import React, {useId} from 'react';
import type {ElementPaint} from '../../types/base';
import {describeElementPaint} from '../../presentation/elementPaintLegend';

/** Named, non-drawing SVG equivalent; no coordinates, viewport, or map semantics change. */
export function ElementPaintLegend({paints}: {paints?: readonly ElementPaint[]}) {
    const id = useId();
    const description = describeElementPaint(paints);
    if (!description) return null;
    return (
        <g role="img" aria-label="Custom element paint" aria-describedby={id}>
            <desc id={id}>{description}</desc>
        </g>
    );
}
