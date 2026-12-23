import React from 'react';
import {act, renderHook} from '@testing-library/react';
import {useSelectionManager} from '../../components/map/hooks/useSelectionManager';
import {useComponentOperations, ComponentOperations} from '../../components/map/hooks/useComponentOperations';
import {MenuActions} from '../../components/map/services/MenuActions';
import {EditingProvider} from '../../components/EditingContext';
import {UndoRedoProvider} from '../../components/UndoRedoProvider';
import {UnifiedConverter} from '../../conversion/UnifiedConverter';
import {featureSwitches} from '../../constants/featureswitches';

const marker = 'SYNTHETIC_PRIVATE_CONTEXT_73';
const source = "A+'Orders'>B; " + marker;
const link = {start: 'A', end: 'B', flow: true, flowValue: 'Orders', future: true, past: false, context: marker, line: 0};
const noop = () => {};
const ops: ComponentOperations = {handleDeleteComponent: noop, handleDeleteLink: noop, handleEditComponent: noop,
    handleToggleInertia: noop, handleEvolveComponent: noop, handleMethodApplication: noop};
function expectNoContext(log: jest.SpyInstance) {
    expect(JSON.stringify(log.mock.calls)).not.toContain(marker);
}

describe('link debug privacy', () => {
    let log: jest.SpyInstance;
    beforeEach(() => {log = jest.spyOn(console, 'log').mockImplementation(noop);});
    afterEach(() => jest.restoreAllMocks());

    test('selection preserves the context snapshot without logging it', () => {
        const {result} = renderHook(() => useSelectionManager({componentOps: ops}));
        act(() => result.current.selectLink(link));
        expect(result.current.getSelectedLink()?.linkData).toEqual(link);
        expectNoContext(log);
    });

    test('context menu forwards full link identity without logging it', () => {
        const onDeleteLink = jest.fn();
        const hide = jest.fn();
        const actions = new MenuActions({mapText: source, onDeleteLink}, noop, noop);
        actions.handleDeleteLink({type: 'link', id: 'A->B', name: 'A->B',
            properties: {source: 'A', target: 'B', type: 'flow'}, linkData: link}, hide);
        expect(onDeleteLink).toHaveBeenCalledWith(link);
        expect(hide).toHaveBeenCalled();
        expectNoContext(log);
    });

    test('toolbar deletion still changes the selected source without logging context', () => {
        const mutateMapText = jest.fn();
        const wrapper = ({children}: {children: React.ReactNode}) => <EditingProvider>
            <UndoRedoProvider mapText={source} mutateMapText={noop}>{children}</UndoRedoProvider>
        </EditingProvider>;
        const {result} = renderHook(() => useComponentOperations({mapText: source, mutateMapText,
            wardleyMap: new UnifiedConverter(featureSwitches).parse(source), showUserFeedback: noop}), {wrapper});
        log.mockClear();
        act(() => result.current.handleDeleteLink(link));
        expect(mutateMapText).toHaveBeenCalledWith('', 'canvas-delete', expect.any(String));
        expectNoContext(log);
    });
});
