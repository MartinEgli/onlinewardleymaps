import {renderHook, act} from '@testing-library/react';
import {useComponentOperations} from '../../components/map/hooks/useComponentOperations';
import {createEmptyMap} from '../../types/unified/map';

jest.mock('../../hooks/useMapComponentDeletion', () => ({useMapComponentDeletion: () => ({deleteComponent: jest.fn()})}));
jest.mock('../../components/EditingContext', () => ({useEditing: () => ({startEditing: jest.fn()})}));

describe('Link deletion acceptance at the map-editing entry point', () => {
    test('a missing or ambiguous link is not recorded as a successful edit', () => {
        const mutateMapText = jest.fn();
        const showUserFeedback = jest.fn();
        const {result} = renderHook(() =>
            useComponentOperations({
                mapText: 'A->B;one\nA->B;two',
                wardleyMap: createEmptyMap(),
                mutateMapText,
                showUserFeedback,
            }),
        );
        act(() => result.current.handleDeleteLink({start: 'A', end: 'B', line: 99}));
        expect(mutateMapText).not.toHaveBeenCalled();
        expect(showUserFeedback).toHaveBeenCalledWith(expect.any(String), 'error');
    });

    test('a unique selected flow writes exactly the updated source to undo/redo', () => {
        const mutateMapText = jest.fn();
        const showUserFeedback = jest.fn();
        const {result} = renderHook(() =>
            useComponentOperations({
                mapText: 'A->B\nA+>B\nC->D',
                wardleyMap: createEmptyMap(),
                mutateMapText,
                showUserFeedback,
            }),
        );
        act(() => result.current.handleDeleteLink({start: 'A', end: 'B', flow: true, line: 1}));
        expect(mutateMapText).toHaveBeenCalledTimes(1);
        expect(mutateMapText).toHaveBeenCalledWith('A->B\nC->D', 'canvas-delete', expect.stringContaining('Flow link'));
        expect(showUserFeedback).toHaveBeenCalledWith(expect.any(String), 'success');
    });
});
