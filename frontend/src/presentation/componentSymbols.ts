import type {ComponentPresentationSymbol, MapParseError, WardleyMap} from '../types/base';
import {unescapeComponentNameFromMapText} from '../utils/componentNameMatching';

interface Selector {
    name: string;
    symbol?: ComponentPresentationSymbol['symbol'];
    row: number;
}

function diagnostic(row: number, detail: string): MapParseError {
    return {line: row, name: 'Invalid symbol directive on source line ' + (row + 1) + ': ' + detail};
}

function isWhitespace(char: string): boolean {
    return /\s/.test(char);
}

function isLineTerminator(char: string): boolean {
    return char === '\n' || char === '\r' || char === '\u2028' || char === '\u2029';
}

function skipWhitespace(text: string, cursor: number): number {
    while (cursor < text.length && isWhitespace(text[cursor])) cursor++;
    return cursor;
}

// A quoted component selector is explicit syntax, even when its tail is malformed.
function explicitQuoteStart(text: string): number {
    const component = skipWhitespace(text, 'symbol'.length);
    if (component === 'symbol'.length || !text.startsWith('component', component)) return -1;
    const afterComponent = component + 'component'.length;
    const quote = skipWhitespace(text, afterComponent);
    return quote > afterComponent && text[quote] === '"' ? quote : -1;
}

function hasNativeOperator(text: string): boolean {
    // Compute the next reachable closing quote in one backward pass.
    // An incomplete span remains visible, while a later quote can still
    // start a complete span as in the former global replacement.
    const closing = new Int32Array(text.length + 1);
    closing[text.length] = -1;
    for (let cursor = text.length - 1; cursor >= 0; cursor--) {
        const char = text[cursor];
        if (char === '"') closing[cursor] = cursor;
        else if (char === '\\') {
            closing[cursor] = cursor + 1 < text.length && !isLineTerminator(text[cursor + 1])
                ? closing[cursor + 2] : -1;
        } else closing[cursor] = closing[cursor + 1];
    }
    for (let cursor = 0; cursor < text.length;) {
        if (text[cursor] === '"' && closing[cursor + 1] >= 0) {
            // Replacing the complete span with a space cannot create an operator.
            cursor = closing[cursor + 1] + 1;
            continue;
        }
        if (text[cursor] === ';') return false;
        if (text.startsWith('->', cursor) || text.startsWith('+<>', cursor) ||
            text.startsWith('+>', cursor) || text.startsWith('+<', cursor) ||
            text.startsWith("+'", cursor)) return true;
        cursor++;
    }
    return false;
}

function parseSelector(text: string, quote: number): {quotedName: string; tail?: string} | undefined {
    if (quote < 0) return undefined;
    let cursor = quote + 1;
    while (cursor < text.length) {
        const char = text[cursor];
        if (char === '"') {
            const quotedName = text.slice(quote, cursor + 1);
            cursor++;
            if (cursor === text.length) return {quotedName};
            if (!isWhitespace(text[cursor])) return undefined;
            cursor = skipWhitespace(text, cursor);
            const tailStart = cursor;
            for (; cursor < text.length; cursor++) {
                if (isLineTerminator(text[cursor])) return undefined;
            }
            return {quotedName, tail: text.slice(tailStart)};
        }
        if (char === '\\') {
            const escaped = text[cursor + 1];
            if (escaped === undefined || !'"\\nrt[]'.includes(escaped)) return undefined;
            cursor += 2;
        } else {
            if (char.charCodeAt(0) <= 0x1f) return undefined;
            cursor++;
        }
    }
    return undefined;
}


/** Preserve physical rows and let all unrelated native extraction strategies operate as before. */
export function extractComponentSymbols(data: string): {mapText: string; selectors: Selector[]; errors: MapParseError[]} {
    const selectors: Selector[] = [];
    const errors: MapParseError[] = [];
    const lines = data.split('\n').map((line, row) => {
        const text = line.trim();
        if (!text.startsWith('symbol') || (text.length > 'symbol'.length && !isWhitespace(text['symbol'.length]))) return line;
        const quote = explicitQuoteStart(text);
        if (quote < 0 && hasNativeOperator(text)) return line;
        const match = parseSelector(text, quote);
        if (!match) {
            errors.push(diagnostic(row, 'use symbol component "name" data|knowledge'));
            return '';
        }
        const name = unescapeComponentNameFromMapText(match.quotedName);
        const symbol = match.tail === 'data' || match.tail === 'knowledge' ? match.tail : undefined;
        if (!symbol || !name) errors.push(diagnostic(row, 'use a non-empty quoted name and data or knowledge'));
        if (name) selectors.push({name, symbol, row});
        return '';
    });
    return {mapText: lines.join('\n'), selectors, errors};
}

interface OrdinaryCandidate {
    name: string;
    inertia?: boolean;
    evolving?: boolean;
    evolved?: boolean;
    pseudoComponent?: boolean;
    pipeline?: boolean;
    decorators?: Record<string, boolean>;
}

export function resolveComponentSymbols(map: WardleyMap, selectors: readonly Selector[]): {symbols: ComponentPresentationSymbol[]; errors: MapParseError[]} {
    const symbols: ComponentPresentationSymbol[] = [];
    const errors: MapParseError[] = [];
    const counts = new Map<string, number>();
    for (const selector of selectors) counts.set(selector.name, (counts.get(selector.name) ?? 0) + 1);
    const forbidden = new Set<string>([...map.anchors, ...map.submaps].map(node => node.name));
    for (const pipeline of map.pipelines) {
        if (typeof pipeline.name === 'string') forbidden.add(pipeline.name);
        if (Array.isArray(pipeline.components)) {
            for (const child of pipeline.components) {
                if (child && typeof child.name === 'string') forbidden.add(child.name);
            }
        }
    }
    for (const evolved of map.evolved) {
        if (typeof evolved.name === 'string') forbidden.add(evolved.name);
        if (typeof evolved.override === 'string') forbidden.add(evolved.override);
    }
    for (const paint of map.presentation.elementPaint ?? []) {
        if (paint.kind === 'component') forbidden.add(paint.name);
    }
    const candidates = new Map<string, OrdinaryCandidate[]>();
    for (const element of map.elements as OrdinaryCandidate[]) {
        const existing = candidates.get(element.name) ?? [];
        existing.push(element);
        candidates.set(element.name, existing);
    }
    for (const {name, symbol, row} of selectors) {
        if (counts.get(name)! > 1) {
            errors.push(diagnostic(row, 'duplicate selector'));
            continue;
        }
        if (!symbol) continue;
        const matching = candidates.get(name) ?? [];
        const node = matching[0];
        if (matching.length !== 1 || forbidden.has(name) || node.inertia || node.evolving || node.evolved ||
            node.pseudoComponent || node.pipeline || Object.values(node.decorators ?? {}).some(Boolean)) {
            errors.push(diagnostic(row, 'target must be one undecorated ordinary component without conflicting presentation'));
            continue;
        }
        if (map.presentation.style !== 'plain') {
            errors.push(diagnostic(row, 'standard symbols require the plain style'));
            continue;
        }
        symbols.push({name, symbol});
    }
    return {symbols, errors};
}
