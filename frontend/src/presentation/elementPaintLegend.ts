import type {ElementPaint} from '../types/base';

/** Describe effective configured overrides in source order, without assigning semantic meaning to colour. */
export function describeElementPaint(paints: readonly ElementPaint[] = []): string | null {
    const effective = new Map<string, ElementPaint>();
    for (const paint of paints) {
        if (paint.kind === 'component') {
            const key = JSON.stringify(['component', paint.name]);
            const existing = effective.get(key);
            effective.set(key, {
                kind: 'component',
                name: paint.name,
                fill: paint.fill ?? (existing?.kind === 'component' ? existing.fill : undefined),
                stroke: paint.stroke ?? (existing?.kind === 'component' ? existing.stroke : undefined),
            });
        } else {
            // Directed endpoints remain separate, including names containing arrow characters.
            effective.set(JSON.stringify(['link', paint.start, paint.end]), {...paint});
        }
    }
    const entries: string[] = [];
    for (const paint of effective.values()) {
        if (paint.kind === 'component') {
            const fields = [paint.fill ? `fill ${paint.fill}` : '', paint.stroke ? `stroke ${paint.stroke}` : ''].filter(Boolean);
            if (fields.length) entries.push(`Component ${JSON.stringify(paint.name)}: ${fields.join(', ')}.`);
        } else {
            entries.push(`Link from ${JSON.stringify(paint.start)} to ${JSON.stringify(paint.end)}: stroke ${paint.stroke}.`);
        }
    }
    if (entries.length === 0) return null;
    return `Configured presentation-only paint overrides. ${entries.join(' ')} Only matching rendered elements are affected.`;
}
