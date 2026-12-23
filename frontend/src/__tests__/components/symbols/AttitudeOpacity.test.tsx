import React from 'react';
import {render} from '@testing-library/react';
import {Plain} from '../../../constants/mapstyles';
import AttitudeSymbol from '../../../components/symbols/AttitudeSymbol';

describe('attitude opacity overrides (#35)', () => {
    test('explicit opacity zero overrides theme fallbacks without losing colours or geometry', () => {
        const {container} = render(<svg><AttitudeSymbol attitude="pioneers" styles={Plain.attitudes}
            height={120} width={280} fill="#112233" stroke="#abcdef" fillOpacity={0} strokeOpacity={0} /></svg>);
        const rect = container.querySelector('rect');
        expect(rect).toHaveAttribute('fill', '#112233');
        expect(rect).toHaveAttribute('stroke', '#abcdef');
        expect(rect).toHaveAttribute('fill-opacity', '0');
        expect(rect).toHaveAttribute('stroke-opacity', '0');
        expect(rect).toHaveAttribute('width', '280');
        expect(rect).toHaveAttribute('height', '120');
    });

    test('omitted opacity retains the existing theme defaults independently', () => {
        const {container, rerender} = render(<svg><AttitudeSymbol attitude="pioneers" styles={Plain.attitudes} height={120} width={280} /></svg>);
        const rect = container.querySelector('rect');
        const defaults = Plain.attitudes.pioneers;
        expect(defaults).toBeDefined();
        expect(rect).toHaveAttribute('fill-opacity', String(defaults?.fillOpacity));
        expect(rect).toHaveAttribute('stroke-opacity', String(defaults?.strokeOpacity));
        rerender(<svg><AttitudeSymbol attitude="pioneers" styles={Plain.attitudes}
            height={120} width={280} fillOpacity={0.25} /></svg>);
        expect(rect).toHaveAttribute('fill-opacity', '0.25');
        expect(rect).toHaveAttribute('stroke-opacity', String(defaults?.strokeOpacity));
    });
});
