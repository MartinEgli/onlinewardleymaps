import {scanComments} from '../conversion/CommentScanner';
import {escapeComponentNameForMapText} from './componentNameMatching';

export interface LinkDeletionIdentity {
    start: string;
    end: string;
    flow?: boolean;
    flowValue?: string;
    /** Zero-based source line, if available. An unambiguous exact match is the fallback. */
    line: number;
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
    const complete = (body: string) => new RegExp('^\\s*' + body + '\\s*(?:(?:;|//).*)?$');
    const direct = (arrow: string) => start + '\\s*' + arrow + '\\s*' + end;

    if (!identity.flow) {
        return [complete(direct('->')), complete(direct('<->')), complete(end + '\\s*<->\\s*' + start)];
    }

    if (identity.flowValue !== undefined && identity.flowValue !== '') {
        const value = escapeRegExp(identity.flowValue);
        return [complete(direct("\\+'" + value + "'(?:<>|>|<)")), complete(direct('->\\s*>') + '\\s*:\\s*' + value)];
    }

    return [complete(direct('(?:\\+<>|\\+>|\\+<|->\\s*>)'))];
}

/**
 * Remove exactly the selected dependency. Both the toolbar and selection-service
 * paths use the same matcher, so neither can silently delete a different link.
 */
export function deleteExactLink(mapText: string, identity: LinkDeletionIdentity): string {
    if (typeof identity.start !== 'string' || typeof identity.end !== 'string' || !identity.start.trim() || !identity.end.trim())
        return mapText;
    const lines = mapText.split('\n');
    const patterns = getLinkPatterns(identity);
    const candidates: number[] = [];
    const scanned = scanComments(mapText);
    if (scanned.errors.length > 0) return mapText;
    const cleanedLines = scanned.mapText.split('\n');
    for (let index = 0; index < cleanedLines.length; index++) {
        if (patterns.some(pattern => pattern.test(cleanedLines[index].trim()))) candidates.push(index);
    }
    const selected = candidates.includes(identity.line) ? identity.line : candidates.length === 1 ? candidates[0] : -1;
    if (selected === -1) return mapText;
    // Refuse deletion when a block comment shares the physical source line:
    // removing the whole line could remove unrelated comment structure.
    if (!patterns.some(pattern => pattern.test(lines[selected].trim()))) return mapText;
    if (selected === lines.length - 1 && selected > 0 && lines[selected - 1].endsWith('\r')) {
        lines[selected - 1] = lines[selected - 1].slice(0, -1);
    }
    return lines.filter((_, index) => index !== selected).join('\n');
}
