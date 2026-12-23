import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react';
import {ComponentSelectionProvider} from '../../components/ComponentSelectionContext';
import {EditingProvider} from '../../components/EditingContext';
import {FeatureSwitchesProvider} from '../../components/FeatureSwitchesContext';
import {UndoRedoProvider} from '../../components/UndoRedoProvider';
import {ComponentLinkHighlightProvider} from '../../components/contexts/ComponentLinkHighlightContext';
import {ContextMenuProvider} from '../../components/map/ContextMenuProvider';
import {ComponentRenderer} from '../../components/map/renderers/ComponentRenderer';
import {Plain} from '../../constants/mapstyles';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {MapElements} from '../../processing/MapElements';
import {IProvideFeatureSwitches} from '../../types/base';

jest.mock('../../hooks/useI18n', () => ({
    useI18n: () => ({t: (key: string, fallback?: string) => fallback || key, originalT: (key: string) => key}),
}));

const source = [
    'component Platform [0.8,0.5]',
    'pipeline Platform [0.2,0.8]',
    '{',
    '    component Old [0.3]',
    '    evolve Old->Future 0.8',
    '}',
    'component Top [0.6,0.3]',
].join('\n');
const switches = {enableNewPipelines: true, enableDoubleClickRename: true} as IProvideFeatureSwitches;

test.each(['left-click', 'right-click'] as const)(
    'read-only pipeline future %s dismisses the previously opened real context menu',
    action => {
        jest.useFakeTimers();
        try {
            const map = new UnifiedConverter(switches).parse(source);
            const mapElements = new MapElements(map);
            const futureId = map.pipelines[0].components[0].id + '_evolved';
            const ordinaryId = map.components.find(c => c.name === 'Top')!.id;
            const mutate = jest.fn(),
                remove = jest.fn(),
                edit = jest.fn(),
                clicked = jest.fn();
            const view = render(
                <FeatureSwitchesProvider value={switches}>
                    <UndoRedoProvider mapText={source} mutateMapText={mutate}>
                        <ComponentSelectionProvider>
                            <ContextMenuProvider mapText={source} wardleyMap={map} onDeleteComponent={remove} onEditComponent={edit}>
                                <ComponentLinkHighlightProvider>
                                    <EditingProvider>
                                        <svg>
                                            <ComponentRenderer
                                                mapElements={mapElements}
                                                mapDimensions={{width: 1000, height: 700}}
                                                mapStyleDefs={Plain}
                                                mapText={source}
                                                mutateMapText={mutate}
                                                scaleFactor={1}
                                                setHighlightLine={jest.fn()}
                                                clicked={clicked}
                                                enableAccelerators={false}
                                                mapAccelerators={[]}
                                            />
                                        </svg>
                                    </EditingProvider>
                                </ComponentLinkHighlightProvider>
                            </ContextMenuProvider>
                        </ComponentSelectionProvider>
                    </UndoRedoProvider>
                </FeatureSwitchesProvider>,
            );
            const ordinary = view.container.querySelector('[id="element_circle_' + ordinaryId + '"]')!;
            const future = view.container.querySelector('[id="element_circle_' + futureId + '"]')!;
            fireEvent.contextMenu(ordinary, {clientX: 80, clientY: 90});
            const priorMenu = screen.getByRole('menu');
            expect(priorMenu.querySelectorAll('[role="menuitem"]').length).toBeGreaterThan(0);
            act(() => jest.advanceTimersByTime(150));
            const button = action === 'left-click' ? 0 : 2;
            fireEvent.mouseDown(future, {button, clientX: 800, clientY: 151});
            fireEvent.mouseUp(future, {button, clientX: 800, clientY: 151});
            if (action === 'left-click') fireEvent.click(future);
            else fireEvent.contextMenu(future);
            expect(screen.queryByRole('menu')).toBeNull();
            expect(remove).not.toHaveBeenCalled();
            expect(edit).not.toHaveBeenCalled();
            expect(mutate).not.toHaveBeenCalled();
            expect(clicked).not.toHaveBeenCalled();
            // The ordinary node is still fully interactive after dismissal.
            fireEvent.contextMenu(ordinary);
            expect(screen.getByRole('menu')).toBeTruthy();
        } finally {
            jest.useRealTimers();
        }
    },
);
