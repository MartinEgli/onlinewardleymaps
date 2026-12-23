import React from 'react';
import {MapDimensions} from '../../../constants/defaults';
import {PRESENTATION_BACKGROUND} from '../../../constants/mapstyles';
import {DefaultThemes} from './Fill';

const fill: DefaultThemes = {
    wardley: 'url(#wardleyGradient)',
    colour: 'none',
    plain: 'none',
    handwritten: 'none',
    dark: '#353347',
    presentation: PRESENTATION_BACKGROUND,
};

export interface MapBackgroundProps {
    mapDimensions: MapDimensions;
    mapStyleClass: string;
    exportBackground?: boolean;
}

const MapBackground: React.FunctionComponent<MapBackgroundProps> = ({mapStyleClass, mapDimensions, exportBackground}) => {
    return (
        <rect
            x="0"
            width={mapDimensions.width}
            y="0"
            height={mapDimensions.height}
            id="fillArea"
            fill={exportBackground ? 'none' : fill[mapStyleClass as keyof DefaultThemes]}
            style={{pointerEvents: 'none'}}
        />
    );
};
export default MapBackground;
