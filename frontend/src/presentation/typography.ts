import type {MapTheme, MapTypography} from '../types/map/styles';

export interface TypographyOptions {
    fontFamily?: string;
    fontSize?: number;
    fontWeight?: string;
}

/** Creates a presentation-only theme override without mutating shared themes. */
export function withTypography(theme: MapTheme, options: TypographyOptions): MapTheme {
    const typography: MapTypography = {...theme.typography};
    const {fontFamily, fontSize, fontWeight} = options;
    if (fontFamily !== undefined) {
        // One local font name with a deterministic fallback; no arbitrary CSS or remote assets.
        if (typeof fontFamily !== "string" || !/^[A-Za-z][A-Za-z0-9 -]{0,59}$/.test(fontFamily.trim())) {
            throw new Error('Invalid typography: use a single local font family name');
        }
        typography.fontFamily = fontFamily.trim() === 'Arial' ? 'Arial, sans-serif' : fontFamily.trim() + ', Arial, sans-serif';
    }
    if (fontSize !== undefined) {
        if (!Number.isInteger(fontSize) || fontSize < 8 || fontSize > 36) {
            throw new Error('Invalid typography: fontSize must be an integer from 8 to 36 pixels');
        }
        typography.fontSize = fontSize + 'px';
    }
    if (fontWeight !== undefined) {
        if (typeof fontWeight !== "string" || !/^(normal|bold|[1-9]00)$/.test(fontWeight)) {
            throw new Error('Invalid typography: fontWeight must be normal, bold or 100–900');
        }
        typography.fontWeight = fontWeight;
    }
    if (fontFamily === undefined && fontSize === undefined && fontWeight === undefined) return theme;
    const size = typography.fontSize === undefined ? {} : {fontSize: typography.fontSize};
    const weight = typography.fontWeight === undefined ? {} : {fontWeight: typography.fontWeight};
    return {
        ...theme,
        typography,
        ...(typography.fontFamily === undefined ? {} : {fontFamily: typography.fontFamily}),
        ...size,
        anchor: theme.anchor ? {...theme.anchor, ...size} : undefined,
        attitudes: {...theme.attitudes, ...size},
        component: {...theme.component, ...size, ...weight},
        submap: theme.submap ? {...theme.submap, ...size} : undefined,
        link: theme.link && typography.fontSize !== undefined ? {...theme.link, contextFontSize: typography.fontSize} : theme.link,
        note: {...theme.note, ...size, ...weight},
    };
}
