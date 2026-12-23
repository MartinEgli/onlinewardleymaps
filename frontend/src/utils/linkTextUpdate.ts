import {FlowLink} from '../types/unified/links';
import {findExactLinkSource} from './linkDeletion';

export interface LinkTextUpdateResult {
    success: boolean;
    error?: string;
}

/** Update only the selected physical dependency declaration, preserving unrelated source. */
export const updateLinkContextText = (
    mapText: string,
    link: FlowLink,
    newContextText: string,
): {mapText: string; result: LinkTextUpdateResult} => {
    const reject = (error: string) => ({mapText, result: {success: false, error}});
    if (!mapText || typeof mapText !== 'string') return reject('Invalid map text provided');
    if (typeof newContextText !== 'string' || /[\n\r;]|\/\/|\/\*/.test(newContextText))
        return reject('Link context must be single-line text without syntax or comment delimiters');
    const context = newContextText.trim();
    const match = findExactLinkSource(mapText, link, false);
    if (!match) return reject('Selected link could not be identified uniquely');
    if (link.context !== undefined && (match.context ?? '').trim() !== link.context)
        return reject('Selected link context has changed');

    // Keep whitespace between the old value and any actual trailing line comment.
    const previous = match.context ?? '';
    const leading = previous.match(/^[ \t]*/)?.[0] ?? '';
    const trailing = previous.trim() ? previous.match(/[ \t]*$/)?.[0] ?? '' : '';
    const declaration = match.declaration + (match.context !== undefined ? match.beforeContext : '');
    const suffix = (match.context !== undefined ? trailing : match.beforeContext) + match.lineComment + match.lineEnding;
    const edited = declaration + (context ? ';' + leading + context : '') + suffix;
    const lines = mapText.split('\n');
    lines[match.index] = edited;
    return {mapText: lines.join('\n'), result: {success: true}};
};
