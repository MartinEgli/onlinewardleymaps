import React, {memo, MouseEvent} from 'react';
import {MapComponentTheme} from '../../constants/mapstyles';
import {BaseMapElement, EvolvableElement, LabelableElement} from '../../types/unified';

interface ModernComponentSymbolProps {
    onClick?: (e: MouseEvent<SVGElement>) => void;
    onMouseEnter?: (e: MouseEvent<SVGElement>) => void;
    onMouseLeave?: (e: MouseEvent<SVGElement>) => void;
    id?: string;
    cx?: string;
    cy?: string;
    styles: MapComponentTheme;
    component?: BaseMapElement & EvolvableElement & LabelableElement;
    standardSymbol?: 'data' | 'knowledge';
    evolved?: boolean; // Support for evolved prop used in icons.tsx
}

const ComponentSymbol: React.FunctionComponent<ModernComponentSymbolProps> = ({id, cx, cy, component, onClick, onMouseEnter, onMouseLeave, styles, standardSymbol}) => {
    const evolved = component?.evolved || false;

    // Provide default styles if none are provided (for testing)
    const defaultStyles = {
        fill: '#ffffff',
        stroke: '#000000',
        strokeWidth: 1,
        radius: 8,
        evolved: '#ff0000',
        evolvedFill: '#ffcccc',
    };

    const safeStyles = styles || defaultStyles;
    const fill = evolved ? safeStyles.evolvedFill : safeStyles.fill;
    const stroke = evolved ? safeStyles.evolved : safeStyles.stroke;

    if (standardSymbol) {
        const label = standardSymbol === 'data' ? 'Data' : 'Knowledge';
        return <circle id={id} cx={cx} cy={cy} r={safeStyles.radius} strokeWidth={safeStyles.strokeWidth}
            stroke="#111" fill={standardSymbol === 'data' ? '#333' : '#B3B3B3'}
            data-wardley-symbol={standardSymbol} role="img" aria-label={label}
            onClick={onClick} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
            <title>{label}</title>
        </circle>;
    }

    return (
        <circle
            id={id}
            cx={cx}
            cy={cy}
            strokeWidth={safeStyles.strokeWidth}
            r={safeStyles.radius}
            stroke={stroke}
            fill={fill}
            onClick={onClick}
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
        />
    );
};

export default memo(ComponentSymbol);
