import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react';
import {ComponentSelectionProvider, useComponentSelection} from '../../components/ComponentSelectionContext';
import {EditingProvider} from '../../components/EditingContext';
import {FeatureSwitchesProvider} from '../../components/FeatureSwitchesContext';
import {ComponentLinkHighlightProvider} from '../../components/contexts/ComponentLinkHighlightContext';
import KeyboardShortcutHandler from '../../components/map/KeyboardShortcutHandler';
import {ComponentRenderer} from '../../components/map/renderers/ComponentRenderer';
import {Plain} from '../../constants/mapstyles';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {MapElements} from '../../processing/MapElements';
import {IProvideFeatureSwitches} from '../../types/base';

const mockShowMenu = jest.fn();
jest.mock('../../components/map/ContextMenuProvider', () => ({
    useContextMenu: () => ({showContextMenu: mockShowMenu, hideContextMenu: jest.fn()}),
}));
jest.mock('../../hooks/useI18n', () => ({
    useI18n: () => ({t: (key: string) => key, originalT: (key: string) => key}),
}));

const source = [
    'component Platform [0.8,0.5]',
    'pipeline Platform [0.2,0.8]',
    '{',
    '    component Old [0.3] label [9,16]',
    '    evolve Old->Future 0.8 label [9,4]',
    '}',
    'component Top [0.6,0.3]',
    'evolve Top->Future 0.9 label [10,6]',
].join('\n');
const switches = {enableNewPipelines: true, enableDoubleClickRename: true} as IProvideFeatureSwitches;

function renderFixture() {
    const map = new UnifiedConverter(switches).parse(source);
    const mapElements = new MapElements(map);
    const id = map.pipelines[0].components[0].id + '_evolved';
    const ordinaryId = map.components.find(c => c.name === 'Top')!.id;
    const mutateMapText = jest.fn(),
        clicked = jest.fn(),
        edit = jest.fn(),
        remove = jest.fn(),
        backgroundClick = jest.fn();
    const clearOtherSelection = jest.fn();
    const Actions = () => {
        const selection = useComponentSelection();
        return (
            <KeyboardShortcutHandler
                toolbarItems={[]}
                isEnabled={true}
                currentSelectedTool={null}
                selectedComponentId={selection.getSelectedComponentId()}
                onToolSelect={jest.fn()}
                onEditComponent={edit}
                onDeleteComponent={remove}
                clearSelection={selection.clearSelection}
            />
        );
    };
    const view = render(
        <FeatureSwitchesProvider value={switches}>
            <ComponentSelectionProvider>
                <ComponentLinkHighlightProvider>
                    <EditingProvider>
                        <Actions />
                        <svg onClick={backgroundClick}>
                            <ComponentRenderer
                                mapElements={mapElements}
                                mapDimensions={{width: 1000, height: 700}}
                                mapStyleDefs={Plain}
                                mapText={source}
                                mutateMapText={mutateMapText}
                                scaleFactor={1}
                                setHighlightLine={jest.fn()}
                                clicked={clicked}
                                onReadOnlyInteraction={clearOtherSelection}
                                enableAccelerators={false}
                                mapAccelerators={[]}
                            />
                        </svg>
                    </EditingProvider>
                </ComponentLinkHighlightProvider>
            </ComponentSelectionProvider>
        </FeatureSwitchesProvider>,
    );
    return {...view, id, ordinaryId, mutateMapText, clicked, edit, remove, backgroundClick, clearOtherSelection};
}

beforeEach(() => mockShowMenu.mockClear());

test('future pipeline member cannot drag its node and alter same-name unrelated evolution', () => {
    const view = renderFixture();
    const circle = view.container.querySelector('[id="element_circle_' + view.id + '"]')!;
    expect(circle).not.toBeNull();
    fireEvent.mouseDown(circle, {button: 0, clientX: 800, clientY: 151});
    fireEvent.mouseMove(document, {clientX: 830, clientY: 151});
    fireEvent.mouseUp(document, {clientX: 830, clientY: 151});
    expect(view.mutateMapText).not.toHaveBeenCalled();
});

test('future pipeline member cannot move or enter rename mode on its label', () => {
    const view = renderFixture();
    const label = screen.getByTestId(view.id + '-text');
    fireEvent.mouseDown(label, {clientX: 10, clientY: 20});
    fireEvent.mouseMove(document, {clientX: 60, clientY: 40});
    fireEvent.mouseUp(label, {clientX: 60, clientY: 40});
    fireEvent.doubleClick(label);
    expect(view.mutateMapText).not.toHaveBeenCalled();
    expect(view.container.querySelector('textarea')).toBeNull();
});

test('future pipeline member cannot activate click tools, menu or keyboard actions; normal node remains selectable', () => {
    const view = renderFixture();
    const circle = view.container.querySelector('[id="element_circle_' + view.id + '"]')!;
    fireEvent.click(circle);
    fireEvent.contextMenu(circle);
    fireEvent.keyDown(document, {key: 'Enter'});
    fireEvent.keyDown(document, {key: 'Delete'});
    expect(view.clicked).not.toHaveBeenCalled();
    expect(mockShowMenu).not.toHaveBeenCalled();
    expect(view.edit).not.toHaveBeenCalled();
    expect(view.remove).not.toHaveBeenCalled();
    expect(view.backgroundClick).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).toBeNull();
    const genuine = view.container.querySelector('[id="element_circle_' + view.ordinaryId + '"]')!;
    fireEvent.click(genuine);
    fireEvent.keyDown(document, {key: 'Enter'});
    expect(view.edit).toHaveBeenCalledWith(String(view.ordinaryId));
    view.edit.mockClear();
    fireEvent.click(circle);
    fireEvent.keyDown(document, {key: 'Delete'});
    fireEvent.keyDown(document, {key: 'Enter'});
    expect(view.remove).not.toHaveBeenCalled();
    expect(view.edit).not.toHaveBeenCalled();
    expect(view.clearOtherSelection).toHaveBeenCalled();
    expect(screen.getByRole('img', {name: /Read-only pipeline future: Future/})).toBeTruthy();
});
