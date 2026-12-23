import type {MapTheme} from '../types/map/styles';

export interface ExportStyleOptions {
    background?: string;
    backgroundOpacity?: number;
    stroke?: string;
    strokeWidth?: number;
}

const hexColor = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Apply only presentation changes; preserve shared theme defaults and semantic styles. */
export function withExportStyle(theme: MapTheme, options: ExportStyleOptions): MapTheme {
    const {background, backgroundOpacity, stroke, strokeWidth} = options;
    if (background !== undefined && (typeof background !== 'string' || (background !== 'transparent' && !hexColor.test(background)))) {
        throw new Error('Invalid export style: background must be #RGB, #RRGGBB or transparent');
    }
    if (backgroundOpacity !== undefined && (!Number.isFinite(backgroundOpacity) || backgroundOpacity < 0 || backgroundOpacity > 1)) {
        throw new Error('Invalid export style: backgroundOpacity must be between 0 and 1');
    }
    if (stroke !== undefined && (typeof stroke !== 'string' || !hexColor.test(stroke))) {
        throw new Error('Invalid export style: stroke must be #RGB or #RRGGBB');
    }
    if (strokeWidth !== undefined && (!Number.isFinite(strokeWidth) || strokeWidth < 0.5 || strokeWidth > 8)) {
        throw new Error('Invalid export style: strokeWidth must be between 0.5 and 8');
    }
    if (background === undefined && backgroundOpacity === undefined && stroke === undefined && strokeWidth === undefined) return theme;

    const backgroundOverride = background !== undefined || backgroundOpacity !== undefined
        ? {
              exportBackground: {
                  fill: background === 'transparent' ? 'none' : (background ?? theme.exportBackground?.fill ?? theme.containerBackground ?? 'white'),
                  opacity: backgroundOpacity ?? theme.exportBackground?.opacity ?? 1,
              },
          }
        : {};
    const normalStroke = {
        ...(stroke === undefined ? {} : {stroke}),
        ...(strokeWidth === undefined ? {} : {strokeWidth}),
    };
    return {
        ...theme,
        ...backgroundOverride,
        ...normalStroke,
        ...(stroke === undefined && strokeWidth === undefined ? {} : {
            component: {...theme.component, ...normalStroke},
            link: {...theme.link, ...normalStroke},
        }),
    };
}
