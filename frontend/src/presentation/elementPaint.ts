import type {ElementPaint, MapParseError} from '../types/base';

// Explicitly allow only literal RGB colours. SVG paint servers (url(...)), arbitrary
// CSS, named colours and opacity are not part of this grammar.
const colour = '#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})';
const name = '"(?:[^"\\\\\x00-\x1f]|\\\\["\\\\n])*"';
const field = `(?:fill|stroke)\\s+${colour}`;
const componentPattern = new RegExp(`^paint\\s+component\\s+(${name})\\s+(${field})(?:\\s+(${field}))?$`);
const linkPattern = new RegExp(`^paint\\s+link\\s+(${name})\\s+(${name})\\s+stroke\\s+(${colour})$`);

function parseComponentFields(fields: string[]): {fill?: string; stroke?: string} | undefined {
    const result: {fill?: string; stroke?: string} = {};
    for (const field of fields) {
        const [key, value] = field.split(/\s+/) as ['fill' | 'stroke', string];
        if (result[key] !== undefined) return undefined;
        result[key] = value;
    }
    return result;
}

/** An unquoted paint field with a colour-like value expresses directive intent.
 * Plain dependency names can begin with "paint link" or "paint component"; their
 * quoted endpoints, named flow labels and semicolon contexts are not directives.
 */
function hasExplicitPaintIntent(text: string): boolean {
    if (/^paint\s+(component|link)(?:\s+"|\s*$)/.test(text)) return true;
    if (!/^paint\s+(component|link)\s+/.test(text)) return false;
    const unquoted = text.replace(/"(?:\\.|[^"\\])*"|\+'(?:\\.|[^'\\])*'/g, ' ');
    const beforeContext = unquoted.split(';', 1)[0];
    return /\s(?:fill|stroke)\s+(?:#|url\s*\()/i.test(beforeContext);
}

/** Removes only explicit paint lines from semantic parsing; line offsets remain intact. */
export function extractElementPaint(data: string): {mapText: string; paints: ElementPaint[]; errors: MapParseError[]} {
    const paints: ElementPaint[] = [];
    const errors: MapParseError[] = [];
    const lines = data.split('\n').map((line, index) => {
        const text = line.trim();
        if (!hasExplicitPaintIntent(text)) return line;
        const component = text.match(componentPattern);
        const link = text.match(linkPattern);
        if (component) {
            const parsed = parseComponentFields(component.slice(2).filter(Boolean));
            if (parsed) {
                paints.push({kind: 'component', name: JSON.parse(component[1]), ...parsed});
                return '';
            }
        } else if (link) {
            paints.push({kind: 'link', start: JSON.parse(link[1]), end: JSON.parse(link[2]), stroke: link[3]});
            return '';
        }
        errors.push({line: index + 1, name: 'Invalid paint directive: use quoted names and #RGB or #RRGGBB colours'});
        return '';
    });
    return {mapText: lines.join('\n'), paints, errors};
}

/** Resolves each field independently: the last explicit field wins. Theme objects are immutable. */
export function componentPaint<T extends {fill?: string; stroke?: string}>(theme: T, paints: readonly ElementPaint[], name: string): T {
    let style = theme;
    for (const paint of paints) {
        if (paint.kind !== 'component' || paint.name !== name) continue;
        const {fill, stroke} = paint;
        style = {...style, ...(fill ? {fill} : {}), ...(stroke ? {stroke} : {})};
    }
    return style;
}

export function linkPaint<T extends {stroke?: string}>(theme: T | undefined, paints: readonly ElementPaint[], start: string, end: string): T | undefined {
    let style = theme;
    for (const paint of paints) {
        if (paint.kind === 'link' && paint.start === start && paint.end === end) style = {...style, stroke: paint.stroke} as T;
    }
    return style;
}
