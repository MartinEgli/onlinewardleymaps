import {MapParseError} from '../types/base';
import {maskPipelineRows, PipelineBlockScan} from './PipelineBlockScanner';

interface CoordinateSpan {
    start: number;
    end: number | undefined;
    content: string;
}

/** The first coordinate bracket outside a quoted or escaped component name.
 * End is exclusive and absent for an explicitly unclosed bracket. */
function findBracketSpan(source: string): CoordinateSpan | undefined {
    let quoted = false;
    let quotedBracket: number | undefined;
    let escaped = false;
    let start: number | undefined;
    let depth = 0;
    for (let i = 0; i < source.length; i++) {
        const character = source[i];
        if (escaped) {
            escaped = false;
            continue;
        }
        if (character === '\\') {
            escaped = true;
            continue;
        }
        if (character === '"' && start === undefined) {
            quoted = !quoted;
            quotedBracket = undefined;
            continue;
        }
        if (quoted) {
            if (character === '[' && quotedBracket === undefined) quotedBracket = i;
            continue;
        }
        if (character === '[') {
            if (start === undefined) start = i;
            depth++;
        } else if (character === ']' && start !== undefined) {
            depth--;
            if (depth === 0) return {start, end: i + 1, content: source.slice(start + 1, i)};
        }
    }
    // Keep the established best-effort recovery of an unclosed quoted
    // component or note. A properly closed quote never exposes its brackets.
    if (quoted && quotedBracket !== undefined && start === undefined) {
        const recovered = findBracketSpan(source.slice(quotedBracket));
        if (recovered) return {
            ...recovered,
            start: recovered.start + quotedBracket,
            end: recovered.end === undefined ? undefined : recovered.end + quotedBracket,
        };
    }
    return start === undefined ? undefined : {start, end: undefined, content: source.slice(start + 1)};
}

// Labels are modifiers after a primary bracket. If a fully quoted component
// name is immediately followed by a label directive, the primary bracket is
// absent. An unquoted name ending in the word "label" is still a name.
const quotedLabelOnly = /^\s*(?:component|submap)\s+"(?:[^"\\]|\\.)*"\s+label(?=\s|\[|$)/;

export function findCoordinateSpan(source: string): CoordinateSpan | undefined {
    return quotedLabelOnly.test(source) ? undefined : findBracketSpan(source);
}

interface LabelDirective {
    span?: CoordinateSpan;
    missingPrimary: boolean;
}

function findLabelDirective(source: string): LabelDirective | undefined {
    const evolved = /^\s*evolve\s/.test(source);
    const missingPrimary = quotedLabelOnly.test(source);
    const primary = evolved ? undefined : findCoordinateSpan(source);
    if (!evolved && !missingPrimary && primary?.end === undefined) return undefined;
    const from = evolved || missingPrimary ? 0 : primary!.end!;
    let quoted = false;
    let escaped = false;
    for (let i = from; i < source.length; i++) {
        const char = source[i];
        if (escaped) {
            escaped = false;
            continue;
        }
        if (char === '\\') {
            escaped = true;
            continue;
        }
        if (char === '"') {
            quoted = !quoted;
            continue;
        }
        if (quoted || (i > from && !/\s/.test(source[i - 1])) ||
            !source.startsWith('label', i) ||
            (i + 5 < source.length && !/\s/.test(source[i + 5]) && source[i + 5] !== '[')) continue;
        const suffix = source.slice(i + 5);
        const rest = suffix.trimStart();
        // An unquoted evolve name may legitimately contain "label"; only
        // treat it as a modifier with a bracket or following a numeric maturity.
        if (evolved && !rest.startsWith('[') &&
            !/(?:[\s"])[+-]?(?:\d+(?:\.\d*)?|\.\d+)\s*$/.test(source.slice(0, i))) continue;
        if (!rest.startsWith('[') || suffix === rest) return {missingPrimary};
        const offset = i + 5 + suffix.length - rest.length;
        const relative = findBracketSpan(rest);
        return {missingPrimary, span: relative && {
            ...relative,
            start: relative.start + offset,
            end: relative.end === undefined ? undefined : relative.end + offset,
        }};
    }
    return undefined;
}

function hasExtraClosingBracket(source: string, span: CoordinateSpan): boolean {
    return span.end !== undefined && /^\s*\]/.test(source.slice(span.end));
}

const numericToken = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const pairKeywords = new Set(['component', 'anchor', 'submap', 'note', 'accelerator', 'deaccelerator', 'annotations', 'pipeline']);
const emptySketchKeywords = new Set(['component', 'anchor', 'submap', 'note']);
const attitudeKeywords = new Set(['pioneers', 'settlers', 'townplanners']);

function validTuple(source: string, arities: readonly number[], normalized = true): boolean {
    const tokens = source.split(',').map(token => token.trim());
    return arities.includes(tokens.length) && tokens.every(token => {
        if (!numericToken.test(token)) return false;
        const value = Number(token);
        return Number.isFinite(value) && (!normalized || (value >= 0 && value <= 1));
    });
}

function validLabel(source: string, label: LabelDirective): boolean {
    return !label.missingPrimary && label.span?.end !== undefined &&
        !hasExtraClosingBracket(source, label.span) && validTuple(label.span.content, [2], false);
}

/** Pixel offsets are signed and finite, independent of normalized positions. */
export function extractLabelOffset(source: string): {x: number; y: number} | undefined {
    const label = findLabelDirective(source);
    if (!label || !validLabel(source, label)) return undefined;
    const [x, y] = label.span!.content.split(',').map(token => Number(token.trim()));
    return {x, y};
}

function validOccurrences(content: string): boolean {
    if (!content.trimStart().startsWith('[')) return validTuple(content, [2]);
    // The occurrence list has exactly one level of nested pairs. Text after
    // the outer closing bracket belongs to the annotation, not coordinates.
    const groupPattern = /^\s*\[[^\[\]]*\]\s*(?:,\s*\[[^\[\]]*\]\s*)*$/;
    if (!groupPattern.test(content)) return false;
    return Array.from(content.matchAll(/\[([^\[\]]*)\]/g)).every(match => validTuple(match[1], [2]));
}

/** Validate native normalized locations before legacy decorators can substitute
 * sketch defaults for explicit malformed values. Preserve physical lines
 * and validate actual label pixel pairs separately. Size, links and other source text remain with their own parsers.
 * This gate does not repair or validate pipeline block structure. */
export function validateNativeCoordinates(
    mapText: string,
    structure: PipelineBlockScan,
): {mapText: string; errors: MapParseError[]; pipelineBlocks: PipelineBlockScan} {
    const errors: MapParseError[] = [];
    const invalidRows = new Set<number>();
    const lines = mapText.split('\n').map((line, index) => {
        const trimmed = line.trim();
        // The structural scan, not the appearance of raw braces or the UI
        // projection flag, establishes the native pipeline-member arity.
        const isMember = structure.ownedRows.has(index);
        const keyword = /^([a-z]+)\s/.exec(trimmed)?.[1];
        if (!keyword || (!pairKeywords.has(keyword) && !attitudeKeywords.has(keyword) &&
            keyword !== 'annotation' && keyword !== 'evolve')) return line;
        const label = ['component', 'submap', 'evolve'].includes(keyword) ? findLabelDirective(line) : undefined;
        let error: string | undefined;
        if (keyword !== 'evolve') {
            const span = findCoordinateSpan(line);
            if (span) {
                const emptySketch = span.end !== undefined && span.content.trim() === '' &&
                    emptySketchKeywords.has(keyword) &&
                    !(keyword === 'component' && isMember);
                const arities = attitudeKeywords.has(keyword) ? [2, 4] : (
                    keyword === 'component' && isMember ? [1, 2] : [2]
                );
                const valid = span.end !== undefined && !hasExtraClosingBracket(line, span) &&
                    (emptySketch || (keyword === 'annotation' ? validOccurrences(span.content) : validTuple(span.content, arities)));
                if (!valid) error = 'Invalid coordinates';
            }
        }
        if (!error && label && !validLabel(line, label)) error = 'Invalid label offset';
        if (!error) return line;
        const explanation = error === 'Invalid coordinates'
            ? 'expected finite normalized values from 0 to 1 with valid arity'
            : label?.missingPrimary ? 'a primary coordinate bracket is required before a label offset'
            : 'expected exactly two finite pixel offsets';
        invalidRows.add(index);
        errors.push({line: index, name: error + ' on source line ' + (index + 1) + ': ' + explanation});
        // A diagnostic blocks strict export. Exclude the invalid declaration
        // from partial editor previews, without shifting unrelated line IDs.
        return line.endsWith('\r') ? '\r' : '';
    });
    // If a structurally complete pipeline header has invalid coordinates,
    // its owned body must not become a set of unrelated top-level nodes.
    // Validate every original row first, then hide the failed region using
    // the original physical ownership, without rescanning sanitized source.
    const invalidHeaders = new Set(structure.invalidHeaders);
    const invalidOwnedRows = new Set<number>();
    for (const [header, block] of structure.blocks) {
        if (!invalidRows.has(header)) continue;
        invalidHeaders.add(header);
        for (let row = block.open; row <= block.close; row++) invalidOwnedRows.add(row);
    }
    const validatedText = maskPipelineRows(lines.join('\n'), invalidOwnedRows);
    return {
        mapText: validatedText,
        errors,
        pipelineBlocks: {
            ...structure,
            invalidHeaders,
            topLevelText: maskPipelineRows(validatedText, structure.ownedRows),
        },
    };
}
