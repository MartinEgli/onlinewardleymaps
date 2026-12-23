import {scanComments} from '../conversion/CommentScanner';
import {escapeComponentNameForMapText} from './componentNameMatching';

export interface LinkDeletionIdentity {
    start: string;
    end: string;
    flow?: boolean;
    flowValue?: string;
    future?: boolean;
    past?: boolean;
    context?: string;
    /** Zero-based source line; only callers that omit it may use a unique-match fallback. */
    line?: number;
}

function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function endpointPattern(name: string): string {
    // The parser accepts quoted names even when the name contains no special characters.
    // Match the exact source spelling, never a substring or case-folded approximation.
    const candidates = new Set([JSON.stringify(name), escapeComponentNameForMapText(name)]);
    return '(?:' + [...candidates].map(escapeRegExp).join('|') + ')';
}

function getLinkPatterns(identity: LinkDeletionIdentity): RegExp[] {
    const start = endpointPattern(identity.start);
    const end = endpointPattern(identity.end);
    const complete = (body: string) => new RegExp('^(\\s*' + body + ')([ \\t]*)(?:;(.*))?$');
    const direct = (arrow: string) => start + '\\s*' + arrow + '\\s*' + end;

    const markerMatches = (future: boolean, past: boolean) =>
        (identity.future === undefined || identity.future === future) &&
        (identity.past === undefined || identity.past === past);
    const patterns: RegExp[] = [];
    const add = (body: string, future = false, past = false) => {
        if (markerMatches(future, past)) patterns.push(complete(body));
    };

    if (!identity.flow) {
        add(direct('->'));
        add(direct('<->'));
        add(end + '\\s*<->\\s*' + start);
    } else if (identity.flowValue !== undefined && identity.flowValue !== '') {
        const value = escapeRegExp(identity.flowValue);
        add(direct("\\+'" + value + "'>"), true);
        add(direct("\\+'" + value + "'<"), false, true);
        add(direct("\\+'" + value + "'<>"), true, true);
        add(direct('->\\s*>') + '\\s*:\\s*' + value);
    } else {
        // Preserve the existing parser's marker-to-flag mapping.
        add(direct('\\+>'));
        add(direct('\\+<'), true);
        add(direct('\\+<>'), false, true);
        add(direct('->\\s*>'));
    }
    return patterns;
}

export interface ExactLinkSource {
    index: number;
    declaration: string;
    beforeContext: string;
    context?: string;
    lineComment: string;
    indentation: string;
    lineEnding: string;
}

/** Resolve the declaration against physical source lines, not a substring or an approximate endpoint. */
export function findExactLinkSource(mapText: string, identity: LinkDeletionIdentity): ExactLinkSource | undefined {
    if (typeof identity.start !== 'string' || typeof identity.end !== 'string' || !identity.start.trim() || !identity.end.trim())
        return undefined;
    const lines = mapText.split('\n');
    const patterns = getLinkPatterns(identity);
    const candidates: number[] = [];
    const scanned = scanComments(mapText);
    if (scanned.errors.length > 0) return undefined;
    const cleanedLines = scanned.mapText.split('\n');
    const withoutCR = (line: string) => line.endsWith('\r') ? line.slice(0, -1) : line;
    for (let index = 0; index < cleanedLines.length; index++) {
        if (patterns.some(pattern => pattern.test(withoutCR(cleanedLines[index])))) candidates.push(index);
    }
    const selected = identity.line !== undefined && candidates.includes(identity.line) ? identity.line
        : identity.line === undefined && candidates.length === 1 ? candidates[0] : -1;
    if (selected === -1) return undefined;

    const raw = withoutCR(lines[selected]);
    const cleaned = withoutCR(cleanedLines[selected]);
    let lineComment = '';
    if (raw !== cleaned) {
        // The stripped prefix can be used only when the remainder is one intact line comment.
        // A shared block comment or any other span change must never be rewritten or discarded.
        if (!raw.startsWith(cleaned) || !raw.slice(cleaned.length).startsWith('//')) return undefined;
        lineComment = raw.slice(cleaned.length);
    }
    const match = patterns.map(pattern => pattern.exec(cleaned)).find(value => value !== null);
    if (!match) return undefined;
    // Parsed/UI selections carry context even when its original value was absent.
    // Legacy callers that omit context entirely have no context snapshot.
    if (Object.prototype.hasOwnProperty.call(identity, 'context') &&
        (match[3] ?? '').trim() !== (identity.context ?? '').trim()) return undefined;
    return {
        index: selected, declaration: match[1], beforeContext: match[2], context: match[3], lineComment,
        indentation: raw.match(/^[ \t]*/)?.[0] ?? '', lineEnding: lines[selected].endsWith('\r') ? '\r' : '',
    };
}

/** Remove exactly the selected dependency, leaving any attached line comment intact. */
export function deleteExactLink(mapText: string, identity: LinkDeletionIdentity): string {
    const match = findExactLinkSource(mapText, identity);
    if (!match) return mapText;
    const lines = mapText.split('\n');
    if (match.lineComment) {
        lines[match.index] = match.indentation + match.lineComment + match.lineEnding;
        return lines.join('\n');
    }
    if (match.index === lines.length - 1 && match.index > 0 && lines[match.index - 1].endsWith('\r')) {
        lines[match.index - 1] = lines[match.index - 1].slice(0, -1);
    }
    return lines.filter((_, index) => index !== match.index).join('\n');
}
