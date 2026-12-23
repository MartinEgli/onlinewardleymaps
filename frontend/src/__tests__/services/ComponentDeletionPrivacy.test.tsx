import React from 'react';
import {act, fireEvent, render, renderHook, screen} from '@testing-library/react';
import {Plain} from '../../constants/mapstyles';
import {ComponentSelectionProvider, useComponentSelection} from '../../components/ComponentSelectionContext';
import {UndoRedoProvider} from '../../components/UndoRedoProvider';
import {WysiwygToolbar} from '../../components/map/WysiwygToolbar';
import {useMapComponentDeletion} from '../../hooks/useMapComponentDeletion';

const marker = 'SYNTHETIC_PRIVATE_MAP_71';
const comment = '// ' + marker;
const source = 'component A [0.8,0.2]\ncomponent B [0.4,0.5]\n' + comment;
const noop = () => {};
function SelectEvolution() {
    const selection = useComponentSelection();
    return <button onClick={() => selection.selectComponent('2_evolved')}>Select test evolution</button>;
}

describe('component deletion debug privacy', () => {
    let log: jest.SpyInstance;
    beforeEach(() => {log = jest.spyOn(console, 'log').mockImplementation(noop);});
    afterEach(() => jest.restoreAllMocks());

    test('actual keyboard toolbar deletes selected evolution without logging map text', () => {
        const mapText = source + '\nevolve B->Beta 0.7';
        const mutateMapText = jest.fn();
        render(<ComponentSelectionProvider>
            <UndoRedoProvider mapText={mapText} mutateMapText={mutateMapText}>
                <SelectEvolution/>
                <WysiwygToolbar mapText={mapText} mutateMapText={mutateMapText} mapStyleDefs={Plain}
                    mapDimensions={{width: 800, height: 600}} selectedItem={null} onItemSelect={noop}/>
            </UndoRedoProvider>
        </ComponentSelectionProvider>);
        fireEvent.click(screen.getByRole('button', {name: 'Select test evolution'}));
        fireEvent.keyDown(document, {key: 'Delete'});
        expect(mutateMapText).toHaveBeenCalledWith(source);
        expect(JSON.stringify(log.mock.calls)).not.toContain(marker);
    });

    test('shared deletion hook preserves unrelated source without logging its raw text', () => {
        const mutateMapText = jest.fn();
        const wrapper = ({children}: {children: React.ReactNode}) => <UndoRedoProvider mapText={source} mutateMapText={mutateMapText}>
            {children}
        </UndoRedoProvider>;
        const {result} = renderHook(() => useMapComponentDeletion(), {wrapper});
        act(() => result.current.deleteComponent({mapText: source, componentId: '1'}));
        expect(mutateMapText).toHaveBeenCalledWith('component B [0.4,0.5]\n' + comment);
        expect(JSON.stringify(log.mock.calls)).not.toContain(marker);
    });
});
