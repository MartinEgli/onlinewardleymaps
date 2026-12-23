import {MapParseError} from '../types/base';

interface CommentScanResult {
    mapText: string;
    errors: MapParseError[];
}

/** Remove comments without changing the source-line identity used by editor operations. */
export const scanComments = (source: string): CommentScanResult => {
    let blockStart: number | undefined;

    const lines = source.split('\n').map((line, index) => {
        let result = '';
        let removedLeadingBlock = blockStart !== undefined;
        let quote: '"' | "'" | undefined;
        let escaped = false;
        let urlAddress = false;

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
                result += character;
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
                result += character;
                if (character === ']') urlAddress = false;
                continue;
            }

            if (character === '"' || (character === "'" && result.endsWith('+'))) {
                quote = character;
            } else if (character === '[' && /^url\s/.test(result.trimStart())) {
                urlAddress = true;
            } else if (character === '/' && next === '/') {
                break;
            } else if (character === '/' && next === '*') {
                blockStart = index + 1;
                if (!result.trim()) removedLeadingBlock = true;
                // A removed inline comment separates tokens, rather than merging them.
                if (result.length > 0 && !/\s$/.test(result)) result += ' ';
                cursor++;
                continue;
            }

            result += character;
        }

        return removedLeadingBlock ? result.trimStart() : result;
    });

    return {
        mapText: lines.join('\n'),
        errors: blockStart === undefined ? [] : [{line: blockStart, name: 'Unterminated block comment'}],
    };
};
