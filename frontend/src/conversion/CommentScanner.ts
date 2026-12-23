import {MapParseError} from '../types/base';

interface SourceCodeSpan {
    start: number;
    end: number;
}

interface SourceLineSpans {
    code: SourceCodeSpan[];
    hasComment: boolean;
}

interface CommentScanResult {
    mapText: string;
    errors: MapParseError[];
    sourceSpans?: SourceLineSpans[];
}

/** Remove comments without changing the source-line identity used by editor operations. */
export const scanComments = (source: string, trackSourceSpans = false): CommentScanResult => {
    let blockStart: number | undefined;
    const sourceSpans: SourceLineSpans[] = [];

    const lines = source.split('\n').map((line, index) => {
        let result = '';
        let removedLeadingBlock = blockStart !== undefined;
        let quote: '"' | "'" | undefined;
        let escaped = false;
        let urlAddress = false;
        const spans: SourceLineSpans | undefined = trackSourceSpans
            ? {code: [], hasComment: blockStart !== undefined}
            : undefined;
        if (spans) sourceSpans.push(spans);

        const appendSource = (character: string, cursor: number) => {
            result += character;
            // The final CR belongs to the CRLF line delimiter, not removable code.
            if (!spans || (character === '\r' && cursor === line.length - 1)) return;
            const last = spans.code[spans.code.length - 1];
            if (last?.end === cursor) last.end = cursor + 1;
            else spans.code.push({start: cursor, end: cursor + 1});
        };

        for (let cursor = 0; cursor < line.length; cursor++) {
            const character = line[cursor];
            const next = line[cursor + 1];

            if (blockStart !== undefined) {
                if (character === '*' && next === '/') {
                    blockStart = undefined;
                    cursor++;
                }
                continue;
            }

            if (quote !== undefined) {
                appendSource(character, cursor);
                if (escaped) {
                    escaped = false;
                } else if (character === '\\') {
                    escaped = true;
                } else if (character === quote) {
                    quote = undefined;
                }
                continue;
            }

            if (urlAddress) {
                appendSource(character, cursor);
                if (character === ']') urlAddress = false;
                continue;
            }

            if (character === '"' || (character === "'" && result.endsWith('+'))) {
                quote = character;
            } else if (character === '[' && /^url\s/.test(result.trimStart())) {
                urlAddress = true;
            } else if (character === '/' && next === '/') {
                if (spans) spans.hasComment = true;
                break;
            } else if (character === '/' && next === '*') {
                if (spans) spans.hasComment = true;
                blockStart = index + 1;
                if (!result.trim()) removedLeadingBlock = true;
                // A removed inline comment separates tokens, rather than merging them.
                if (result.length > 0 && !/\s$/.test(result)) result += ' ';
                cursor++;
                continue;
            }

            appendSource(character, cursor);
        }

        return removedLeadingBlock ? result.trimStart() : result;
    });

    return {
        mapText: lines.join('\n'),
        errors: blockStart === undefined ? [] : [{line: blockStart, name: 'Unterminated block comment'}],
        ...(trackSourceSpans ? {sourceSpans} : {}),
    };
};
