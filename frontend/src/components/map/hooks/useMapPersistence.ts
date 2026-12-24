import Router from 'next/router';
import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import * as Defaults from '../../../constants/defaults';
import {useI18n} from '../../../hooks/useI18n';
import {LoadMap} from '../../../repository/LoadMap';
import {MapIteration, OwnApiWardleyMap} from '../../../repository/OwnApiWardleyMap';
import {SaveMap} from '../../../repository/SaveMap';

interface UseMapPersistenceProps {
    currentId: string;
    currentUrl: string;
    setCurrentId: React.Dispatch<React.SetStateAction<string>>;
    mapPersistenceStrategy: string;
    setMapPersistenceStrategy: React.Dispatch<React.SetStateAction<string>>;
    setShouldLoad: React.Dispatch<React.SetStateAction<boolean>>;
    setCurrentUrl: React.Dispatch<React.SetStateAction<string>>;
    setSaveOutstanding: React.Dispatch<React.SetStateAction<boolean>>;
    saveOutstanding: boolean;
    setActionInProgress: React.Dispatch<React.SetStateAction<boolean>>;
    mapIterations: MapIteration[];
    setMapIterations: React.Dispatch<React.SetStateAction<MapIteration[]>>;
    currentIteration: number;
    setCurrentIteration: React.Dispatch<React.SetStateAction<number>>;
    mapText: string;
    mutateMapText: (text: string) => void;
    /** Increment synchronously at editor mutation boundaries, before scheduling state. */
    editGeneration?: React.MutableRefObject<number>;
}

interface UseMapPersistenceReturn {
    saveToRemoteStorage: (hash: string) => Promise<void>;
    loadFromRemoteStorage: () => Promise<void>;
    newMap: (strategy: string) => void;
    saveMap: () => Promise<void>;
    addIteration: () => void;
}

const useCommitEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export const useMapPersistence = (props: UseMapPersistenceProps): UseMapPersistenceReturn => {
    const {
        currentId,
        currentUrl,
        setCurrentId,
        mapPersistenceStrategy,
        setMapPersistenceStrategy,
        setShouldLoad,
        setCurrentUrl,
        setSaveOutstanding,
        saveOutstanding,
        setActionInProgress,
        mapIterations,
        setMapIterations,
        currentIteration,
        setCurrentIteration,
        mapText,
        mutateMapText,
        editGeneration,
    } = props;

    const {t} = useI18n();
    type Operation = {
        kind: 'save' | 'load';
        id: string;
        strategy: string;
        initialUrl: string;
        stableUrl: string;
        temporaryUrl: string;
        navigationRevision: number;
        editRevision: number;
        editGeneration?: React.MutableRefObject<number>;
        mutationRevision?: number;
        settled?: boolean;
        committedId?: string;
        committedStrategy?: string;
    };
    const latest = useRef({
        currentId, currentUrl, mapPersistenceStrategy, mapText, currentIteration, saveOutstanding,
        mapIterations: mapIterations.map(iteration => ({...iteration})),
        navigationRevision: 0,
        editRevision: 0,
        editGeneration,
    });
    const previous = latest.current;
    const navigationChanged = previous.currentId !== currentId || previous.mapPersistenceStrategy !== mapPersistenceStrategy;
    const iterationsChanged = previous.mapIterations.length !== mapIterations.length ||
        previous.mapIterations.some((iteration, index) => iteration.name !== mapIterations[index].name ||
            iteration.mapText !== mapIterations[index].mapText);
    const editChanged = previous.mapText !== mapText || previous.currentIteration !== currentIteration ||
        previous.saveOutstanding !== saveOutstanding || iterationsChanged;
    // Snapshot mutable iteration entries as values. A revision also detects edits
    // which were reverted before the request settled, unlike final-text equality.
    latest.current = {
        currentId, currentUrl, mapPersistenceStrategy, mapText, currentIteration, saveOutstanding,
        mapIterations: mapIterations.map(iteration => ({...iteration})),
        navigationRevision: previous.navigationRevision + (navigationChanged ? 1 : 0),
        editRevision: previous.editRevision + (editChanged ? 1 : 0),
        editGeneration,
    };
    const activity = useRef({
        pending: new Set<Operation>(),
        owner: undefined as Operation | undefined,
        displayOwner: undefined as Operation | undefined,
    });

    // Serialize writes to the same target. Otherwise a slow earlier request
    // can overwrite the remote data after a newer draft has been marked clean.
    type SaveQueue = {tail?: Promise<void>; targetId?: string};
    const saveQueues = useRef(new Map<string, SaveQueue>());

    // Only the most recently requested operation owns state changes. Every
    // pending operation nevertheless contributes to the busy indicator.
    const beginOperation = useCallback(
        (kind: Operation['kind'], id: string, strategy: string, temporaryUrl: string): Operation => {
            const state = activity.current;
            const current = latest.current;
            // The previously completed operation may still own the displayed
            // busy label until React commits the queued URL restoration.
            const priorOwner = state.displayOwner;
            let stableUrl = current.currentUrl;
            // Only inherit a placeholder's underlying URL from the same navigation.
            // After navigation, the old busy label must not restore the old map URL.
            if (priorOwner && stableUrl === priorOwner.temporaryUrl) {
                stableUrl = priorOwner.navigationRevision === current.navigationRevision &&
                    priorOwner.id === id && priorOwner.strategy === strategy
                    ? priorOwner.stableUrl : window.location.href;
            }
            if (state.pending.size === 0) setActionInProgress(true);
            const operation: Operation = {
                kind, id, strategy, initialUrl: current.currentUrl, stableUrl, temporaryUrl,
                navigationRevision: current.navigationRevision, editRevision: current.editRevision,
                editGeneration: current.editGeneration, mutationRevision: current.editGeneration?.current,
            };
            state.pending.add(operation);
            state.owner = operation;
            state.displayOwner = operation;
            setCurrentUrl(temporaryUrl);
            return operation;
        },
        [setActionInProgress, setCurrentUrl],
    );

    const owns = useCallback((operation: Operation) => {
        const state = activity.current;
        return state.owner === operation && state.pending.has(operation) &&
            latest.current.currentId === operation.id && latest.current.mapPersistenceStrategy === operation.strategy &&
            latest.current.navigationRevision === operation.navigationRevision;
    }, []);

    const finishOperation = useCallback(
        (operation: Operation) => {
            const state = activity.current;
            if (!state.pending.delete(operation) || state.pending.size > 0) return;
            const owner = state.owner;
            state.owner = undefined;
            if (owner) {
                const current = latest.current;
                const stillSelected = (current.currentId === owner.id || current.currentId === owner.committedId) &&
                    (current.mapPersistenceStrategy === owner.strategy || current.mapPersistenceStrategy === owner.committedStrategy) &&
                    (current.navigationRevision === owner.navigationRevision ||
                        (current.navigationRevision === owner.navigationRevision + 1 &&
                            (current.currentId === owner.committedId || current.mapPersistenceStrategy === owner.committedStrategy)));
                if (stillSelected && (current.currentUrl === owner.temporaryUrl || current.currentUrl === owner.initialUrl)) {
                    setCurrentUrl(owner.stableUrl);
                } else if (current.currentUrl === owner.temporaryUrl) {
                    // No new operation followed navigation: remove the orphaned
                    // busy label without reintroducing the previous map's URL.
                    setCurrentUrl(window.location.href);
                }
            }
            setActionInProgress(false);
        },
        [setActionInProgress, setCurrentUrl],
    );

    const hasNewerEdit = useCallback((operation: Operation) => {
        const current = latest.current;
        return current.editRevision !== operation.editRevision ||
            current.editGeneration !== operation.editGeneration ||
            operation.editGeneration?.current !== operation.mutationRevision;
    }, []);

    // Network completion is not a React commit. Queue the result and consume it
    // after the next committed render so already-batched editor state is visible,
    // even for callers that cannot supply a mutation-time generation.
    // The native editor supplies the generation too, so a mutation queued at a
    // different React priority also invalidates an older response.
    const completions = useRef<Array<{operation: Operation; apply: () => void; onError: () => void}>>([]);
    const [, setCompletionTick] = useState(0);
    const stageCompletion = useCallback((operation: Operation, apply: () => void, onError: () => void) => {
        if (!activity.current.pending.has(operation) || operation.settled) return;
        operation.settled = true;
        completions.current.push({operation, apply, onError});
        setCompletionTick(tick => tick + 1);
    }, []);
    useCommitEffect(() => {
        const queued = completions.current.splice(0);
        for (const {operation, apply, onError} of queued) {
            try {
                if (owns(operation)) apply();
            } catch {
                if (owns(operation)) onError();
            } finally {
                finishOperation(operation);
            }
        }
    });

    const saveToRemoteStorage = useCallback(
        async (hash: string) => {
            const operation = beginOperation('save', currentId, mapPersistenceStrategy, '(' + t('map.saving', 'saving...') + ')');
            const mapToPersist: OwnApiWardleyMap = {
                mapText,
                imageData: '',
                mapIterations: mapIterations.map(iteration => ({...iteration})),
                readOnly: false,
            };
            const result: {savedId?: string} = {};

            // Stage results while pending, but commit editor state only when
            // the latest owner settles successfully. A prior new-map save
            // may supply the target ID for subsequent queued drafts.
            const followOnActions = async (id: string) => {
                if (activity.current.pending.has(operation) && result.savedId === undefined) result.savedId = id;
            };

            const key = JSON.stringify([mapPersistenceStrategy, hash]);
            const queue: SaveQueue = saveQueues.current.get(key) ?? {};
            saveQueues.current.set(key, queue);
            const predecessor = queue.tail;
            const request = (async () => {
                if (predecessor) await predecessor;
                if (!activity.current.pending.has(operation)) return;
                await SaveMap(mapPersistenceStrategy, mapToPersist, queue.targetId ?? hash, followOnActions);
                if (hash === '' && result.savedId !== undefined) queue.targetId = result.savedId;
            })();
            const tail = request.catch(() => {});
            queue.tail = tail;

            const onError = () => window.alert(t('dialogs.saveError', 'Could not save the map.'));
            try {
                await request;
                const savedId = result.savedId;
                stageCompletion(operation, () => {
                    if (savedId === undefined) return;
                    if (currentId === '' && mapPersistenceStrategy === Defaults.MapPersistenceStrategy.Legacy) {
                        window.location.hash = '#' + savedId;
                    }
                    operation.committedId = savedId;
                    setCurrentId(savedId);
                    operation.stableUrl = window.location.href;
                    // A newer edit is not made clean by saving an older draft.
                    if (!hasNewerEdit(operation) && latest.current.mapText === mapText &&
                        latest.current.mapIterations.length === mapToPersist.mapIterations.length &&
                        latest.current.mapIterations.every((iteration, index) => iteration.name === mapToPersist.mapIterations[index].name &&
                            iteration.mapText === mapToPersist.mapIterations[index].mapText)) {
                        setSaveOutstanding(false);
                    }
                }, onError);
            } catch {
                stageCompletion(operation, onError, onError);
            } finally {
                if (queue.tail === tail && saveQueues.current.get(key) === queue) saveQueues.current.delete(key);
            }
        },
        [currentId, mapPersistenceStrategy, mapText, mapIterations, beginOperation, stageCompletion, hasNewerEdit, setCurrentId, setSaveOutstanding, t],
    );

    const loadFromRemoteStorage = useCallback(async () => {
        const state = activity.current;
        const owner = state.owner;
        if (owner?.kind === 'load' && state.pending.has(owner) && !owner.settled &&
            owner.id === currentId && owner.strategy === mapPersistenceStrategy &&
            owner.navigationRevision === latest.current.navigationRevision) return;

        const operation = beginOperation('load', currentId, mapPersistenceStrategy, '(loading...)');
        const result: {loaded?: {strategy: string; map: OwnApiWardleyMap}} = {};
        const followOnActions = (strategy: string, map: OwnApiWardleyMap) => {
            if (owns(operation) && result.loaded === undefined) result.loaded = {strategy, map};
        };

        const onError = () => {
            setShouldLoad(false);
            window.alert(t('dialogs.loadError', 'Could not load the map.'));
        };
        try {
            await LoadMap(mapPersistenceStrategy, followOnActions, currentId);
            const loaded = result.loaded;
            stageCompletion(operation, () => {
                if (!loaded) return;
                if (hasNewerEdit(operation)) {
                    // Stop automatic retry and never apply a remote result
                    // over an edit made after load began.
                    setShouldLoad(false);
                    window.alert(t('dialogs.loadConflict', 'The map was not loaded because the editor changed while loading.'));
                    return;
                }
                const {strategy, map} = loaded;
                operation.committedStrategy = strategy;
                setMapPersistenceStrategy(strategy);
                setShouldLoad(false);
                mutateMapText(map.mapText);
                if (map.mapIterations && map.mapIterations.length > 0) {
                    setMapIterations(map.mapIterations);
                    setCurrentIteration(0);
                    mutateMapText(map.mapIterations[0].mapText);
                }
                operation.stableUrl = window.location.href;

                if (window.location.hash.indexOf('#clone:') === 0) {
                    operation.stableUrl = '(' + t('map.unsaved', 'unsaved') + ')';
                    setSaveOutstanding(true);
                    operation.committedId = '';
                    setCurrentId('');
                    window.location.hash = '';
                }

                setSaveOutstanding(false);
            }, onError);
        } catch {
            stageCompletion(operation, onError, onError);
        }
    }, [
        mapPersistenceStrategy,
        currentId,
        beginOperation,
        owns,
        stageCompletion,
        hasNewerEdit,
        setMapPersistenceStrategy,
        setShouldLoad,
        mutateMapText,
        setMapIterations,
        setCurrentIteration,
        setSaveOutstanding,
        setCurrentId,
        t,
    ]);

    const newMap = useCallback(
        (strategy: string) => {
            const state = activity.current;
            if (state.pending.size > 0) setActionInProgress(false);
            state.pending.clear();
            completions.current.length = 0;
            state.displayOwner = undefined;
            state.owner = undefined;
            saveQueues.current.delete(JSON.stringify([mapPersistenceStrategy, '']));
            mutateMapText('');
            setShouldLoad(false);
            setCurrentId('');
            setCurrentUrl(`(${t('map.unsaved', 'unsaved')})`);
            setSaveOutstanding(false);
            setCurrentIteration(-1);
            setMapIterations([]);
            setMapPersistenceStrategy(strategy);
            Router.push({pathname: '/'}, undefined, {shallow: true});
        },
        [
            mutateMapText,
            setCurrentId,
            setCurrentUrl,
            setSaveOutstanding,
            setCurrentIteration,
            setMapIterations,
            setMapPersistenceStrategy,
            setActionInProgress,
            setShouldLoad,
            mapPersistenceStrategy,
            t,
        ],
    );

    const saveMap = useCallback(async () => {
        await saveToRemoteStorage(currentId);
    }, [saveToRemoteStorage, currentId]);

    const addIteration = useCallback(() => {
        const iterations = [...mapIterations];
        iterations.push({
            name: `Iteration ${iterations.length + 1}`,
            mapText,
        });
        if (editGeneration) editGeneration.current += 1;
        setMapIterations(iterations);
        setSaveOutstanding(true);
    }, [mapIterations, mapText, setMapIterations, setSaveOutstanding, editGeneration]);

    // Handle beforeunload event to warn about unsaved changes
    useEffect(() => {
        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
            if (saveOutstanding) {
                event.preventDefault();
                event.returnValue = '';
            }
        };

        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [saveOutstanding]);

    return {
        saveToRemoteStorage,
        loadFromRemoteStorage,
        newMap,
        saveMap,
        addIteration,
    };
};
