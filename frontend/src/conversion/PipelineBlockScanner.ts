import type {MapParseError} from '../types/base';

interface PipelineBlock {
    open: number;
    close: number;
}

export interface PipelineBlockScan {
    blocks: ReadonlyMap<number, PipelineBlock>;
    invalidHeaders: ReadonlySet<number>;
    ownedRows: ReadonlySet<number>;
    topLevelText: string;
    errors: MapParseError[];
}

/** Only header braces outside quoted names have structural intent on a header line. */
function hasUnquotedBrace(line: string): boolean {
    let quoted = false;
    let escaped = false;
    for (const char of line) {
        if (quoted) {
            if (escaped) escaped = false;
            else if (char === '\\') escaped = true;
            else if (char === '"') quoted = false;
        } else if (char === '"') quoted = true;
        else if (char === '{' || char === '}') return true;
    }
    return false;
}

/** Mask already identified physical rows; this does not scan syntax again. */
export function maskPipelineRows(text: string, rows: ReadonlySet<number>): string {
    return text.split('\n').map((line, index) => rows.has(index) ? (line.endsWith('\r') ? '\r' : '') : line).join('\n');
}

/**
 * Scan comment-stripped lines, preserving their physical indices. Only complete
 * standalone-brace blocks immediately following a pipeline header are owned by
 * a pipeline. Invalid regions never silently hide unrelated top-level source.
 */
export function scanPipelineBlocks(text: string): PipelineBlockScan {
    const lines = text.split('\n');
    const blocks = new Map<number, PipelineBlock>();
    const invalidHeaders = new Set<number>();
    const errors: MapParseError[] = [];
    let pending: number | undefined;
    let open: {header: number; index: number} | undefined;
    const error = (index: number, name: string) => errors.push({line: index, name: `${name} (line ${index + 1})`});
    const abandon = () => {
        if (open) {
            invalidHeaders.add(open.header);
            error(open.index, 'Unclosed pipeline block');
            open = undefined;
        }
    };
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        if (line.startsWith('pipeline ')) {
            abandon();
            pending = undefined;
            if (hasUnquotedBrace(line)) {
                invalidHeaders.add(i);
                error(i, 'Pipeline block braces must be on separate lines');
            } else pending = i;
            continue;
        }
        if (line === '{') {
            if (open) {
                abandon();
                error(i, 'Nested pipeline block is not supported');
            } else if (pending !== undefined) {
                open = {header: pending, index: i};
            } else error(i, 'Stray pipeline opening brace');
            pending = undefined;
            continue;
        }
        if (line === '}') {
            if (open) {
                blocks.set(open.header, {open: open.index, close: i});
                open = undefined;
            } else error(i, 'Stray pipeline closing brace');
            pending = undefined;
            continue;
        }
        // Literal braces in names, notes, labels, links and URLs are data. Only
        // a line starting with a structural brace can be a malformed delimiter.
        if (/^[{}]/.test(line)) {
            abandon();
            if (pending !== undefined) invalidHeaders.add(pending);
            error(i, 'Pipeline block braces must be on separate lines');
        }
        pending = undefined;
    }
    abandon();
    const masked = new Set<number>();
    for (const block of blocks.values()) {
        for (let i = block.open; i <= block.close; i++) masked.add(i);
    }
    return {
        blocks,
        invalidHeaders,
        ownedRows: masked,
        errors,
        topLevelText: maskPipelineRows(text, masked),
    };
}
