import { useCallback, useEffect, useReducer } from 'react';
import { SAMPLE_FLOOR_PLAN, SAMPLE_PLAN_NAME } from '../data/samplePlan';
import type { FloorPlanItem, Point2D, ToolType } from '../types/floorplan';
import {
  createId,
  rotateFloorPlanItemsAroundCenter,
  rotateFloorPlanItemsAroundPoint,
  translateFloorPlanItem,
} from '../utils/geometry';
import { parseAndValidateFloorPlan, serializeFloorPlan } from '../utils/serialization';

const STORAGE_KEY = 'plandraft_autosave_v1';
const MAX_HISTORY = 100;

export interface FloorPlanState {
  planName: string;
  past: FloorPlanItem[][];
  present: FloorPlanItem[];
  future: FloorPlanItem[][];
  activeTool: ToolType;
  selectedIds: string[];
  snapToGrid: boolean;
  objectSnap: boolean;
  showDimensions: boolean;
}

export type FloorPlanAction =
  | { type: 'SET_TOOL'; tool: ToolType }
  | { type: 'SELECT_ITEM'; id: string | null }
  | { type: 'SELECT_ITEMS'; ids: string[] }
  | { type: 'TOGGLE_SELECT_ITEM'; id: string }
  | { type: 'ADD_SELECT_ITEMS'; ids: string[] }
  | { type: 'SELECT_ALL' }
  | { type: 'SET_PLAN_NAME'; name: string }
  | { type: 'TOGGLE_SNAP' }
  | { type: 'TOGGLE_OBJECT_SNAP' }
  | { type: 'TOGGLE_DIMENSIONS' }
  | { type: 'ADD_ITEM'; item: FloorPlanItem; select?: boolean }
  | { type: 'UPDATE_ITEM_COMMIT'; id: string; updater: (item: FloorPlanItem) => FloorPlanItem }
  | { type: 'UPDATE_ITEM_LIVE'; id: string; updater: (item: FloorPlanItem) => FloorPlanItem }
  | { type: 'REPLACE_ITEMS_LIVE'; items: FloorPlanItem[] }
  | { type: 'TRANSLATE_ITEMS_COMMIT'; ids: string[]; dx: number; dy: number }
  | { type: 'COMMIT_LIVE_SNAPSHOT'; beforeItems: FloorPlanItem[] }
  | { type: 'DELETE_ITEM'; id: string }
  | { type: 'DELETE_ITEMS'; ids: string[] }
  | { type: 'DUPLICATE_ITEM'; id: string }
  | { type: 'DUPLICATE_ITEMS'; ids: string[] }
  | { type: 'ROTATE_ITEM'; id: string; deltaDeg: number }
  | { type: 'ROTATE_ITEMS'; ids: string[]; deltaDeg: number; pivot?: Point2D }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'LOAD_PLAN'; name: string; items: FloorPlanItem[] }
  | { type: 'CLEAR_PLAN' }
  | { type: 'LOAD_SAMPLE' };

function pushHistory(
  state: FloorPlanState,
  nextItems: FloorPlanItem[],
  selectedIds: string[] = state.selectedIds
): FloorPlanState {
  const nextPast = [...state.past, state.present].slice(-MAX_HISTORY);
  return {
    ...state,
    past: nextPast,
    present: nextItems,
    future: [],
    selectedIds,
  };
}

function uniqueIds(ids: string[]): string[] {
  return Array.from(new Set(ids));
}

export function floorPlanReducer(
  state: FloorPlanState,
  action: FloorPlanAction
): FloorPlanState {
  switch (action.type) {
    case 'SET_TOOL':
      return {
        ...state,
        activeTool: action.tool,
        selectedIds: action.tool === 'select' ? state.selectedIds : [],
      };

    case 'SELECT_ITEM':
      return {
        ...state,
        selectedIds: action.id ? [action.id] : [],
      };

    case 'SELECT_ITEMS':
      return {
        ...state,
        selectedIds: uniqueIds(action.ids),
      };

    case 'TOGGLE_SELECT_ITEM': {
      const exists = state.selectedIds.includes(action.id);
      return {
        ...state,
        selectedIds: exists
          ? state.selectedIds.filter((id) => id !== action.id)
          : [...state.selectedIds, action.id],
      };
    }

    case 'ADD_SELECT_ITEMS':
      return {
        ...state,
        selectedIds: uniqueIds([...state.selectedIds, ...action.ids]),
      };

    case 'SELECT_ALL':
      return {
        ...state,
        activeTool: 'select',
        selectedIds: state.present.map((i) => i.id),
      };

    case 'SET_PLAN_NAME':
      return {
        ...state,
        planName: action.name,
      };

    case 'TOGGLE_SNAP':
      return {
        ...state,
        snapToGrid: !state.snapToGrid,
      };

    case 'TOGGLE_OBJECT_SNAP':
      return {
        ...state,
        objectSnap: !state.objectSnap,
      };

    case 'TOGGLE_DIMENSIONS':
      return {
        ...state,
        showDimensions: !state.showDimensions,
      };

    case 'ADD_ITEM': {
      const nextItems = [...state.present, action.item];
      return pushHistory(
        state,
        nextItems,
        action.select ? [action.item.id] : state.selectedIds
      );
    }

    case 'UPDATE_ITEM_COMMIT': {
      let changed = false;
      const nextItems = state.present.map((item) => {
        if (item.id !== action.id) return item;
        changed = true;
        return action.updater(item);
      });
      if (!changed) return state;
      return pushHistory(state, nextItems);
    }

    case 'UPDATE_ITEM_LIVE': {
      const nextItems = state.present.map((item) =>
        item.id === action.id ? action.updater(item) : item
      );
      return {
        ...state,
        present: nextItems,
      };
    }

    case 'REPLACE_ITEMS_LIVE':
      return {
        ...state,
        present: action.items,
      };

    case 'TRANSLATE_ITEMS_COMMIT': {
      if (action.ids.length === 0 || (action.dx === 0 && action.dy === 0)) return state;
      const idSet = new Set(action.ids);
      const nextItems = state.present.map((item) =>
        idSet.has(item.id) ? translateFloorPlanItem(item, action.dx, action.dy) : item
      );
      return pushHistory(state, nextItems);
    }

    case 'COMMIT_LIVE_SNAPSHOT': {
      const nextPast = [...state.past, action.beforeItems].slice(-MAX_HISTORY);
      return {
        ...state,
        past: nextPast,
        future: [],
      };
    }

    case 'DELETE_ITEM': {
      if (!state.present.some((item) => item.id === action.id)) return state;
      const nextItems = state.present.filter((item) => item.id !== action.id);
      return pushHistory(
        state,
        nextItems,
        state.selectedIds.filter((id) => id !== action.id)
      );
    }

    case 'DELETE_ITEMS': {
      if (action.ids.length === 0) return state;
      const idSet = new Set(action.ids);
      const nextItems = state.present.filter((item) => !idSet.has(item.id));
      if (nextItems.length === state.present.length) return state;
      return pushHistory(
        state,
        nextItems,
        state.selectedIds.filter((id) => !idSet.has(id))
      );
    }

    case 'DUPLICATE_ITEM': {
      return floorPlanReducer(state, { type: 'DUPLICATE_ITEMS', ids: [action.id] });
    }

    case 'DUPLICATE_ITEMS': {
      if (action.ids.length === 0) return state;
      const idSet = new Set(action.ids);
      const sources = state.present.filter((item) => idSet.has(item.id));
      if (sources.length === 0) return state;
      const offset = 0.5;
      const copies = sources.map((source) => {
        const translated = translateFloorPlanItem(source, offset, offset);
        const prefix =
          source.type === 'lot-boundary'
            ? 'lot'
            : source.type === 'room-label'
              ? 'label'
              : source.type === 'furniture'
                ? 'furn'
                : source.type;
        return {
          ...translated,
          id: createId(prefix),
        };
      });
      return pushHistory(
        state,
        [...state.present, ...copies],
        copies.map((c) => c.id)
      );
    }

    case 'ROTATE_ITEM':
      return floorPlanReducer(state, {
        type: 'ROTATE_ITEMS',
        ids: [action.id],
        deltaDeg: action.deltaDeg,
      });

    case 'ROTATE_ITEMS': {
      if (action.ids.length === 0) return state;
      const nextItems = action.pivot
        ? rotateFloorPlanItemsAroundPoint(
            state.present,
            action.ids,
            action.deltaDeg,
            action.pivot
          )
        : rotateFloorPlanItemsAroundCenter(state.present, action.ids, action.deltaDeg);
      if (nextItems === state.present) return state;
      return pushHistory(state, nextItems);
    }

    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const nextPast = state.past.slice(0, -1);
      const prevIds = new Set(previous.map((i) => i.id));
      return {
        ...state,
        past: nextPast,
        present: previous,
        future: [state.present, ...state.future].slice(0, MAX_HISTORY),
        selectedIds: state.selectedIds.filter((id) => prevIds.has(id)),
      };
    }

    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      const nextFuture = state.future.slice(1);
      const nextIdSet = new Set(next.map((i) => i.id));
      return {
        ...state,
        past: [...state.past, state.present].slice(-MAX_HISTORY),
        present: next,
        future: nextFuture,
        selectedIds: state.selectedIds.filter((id) => nextIdSet.has(id)),
      };
    }

    case 'LOAD_PLAN':
      return {
        ...pushHistory(state, action.items, []),
        planName: action.name,
        activeTool: 'select',
      };

    case 'CLEAR_PLAN':
      return {
        ...pushHistory(state, [], []),
        planName: 'Untitled Floor Plan',
        activeTool: 'wall',
      };

    case 'LOAD_SAMPLE':
      return {
        ...pushHistory(state, SAMPLE_FLOOR_PLAN, []),
        planName: SAMPLE_PLAN_NAME,
        activeTool: 'select',
      };

    default:
      return state;
  }
}

export function createInitialState(useStorage = true): FloorPlanState {
  if (useStorage && typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const result = parseAndValidateFloorPlan(saved);
        if (result.ok) {
          return {
            planName: result.doc.name,
            past: [],
            present: result.doc.items,
            future: [],
            activeTool: 'select',
            selectedIds: [],
            snapToGrid: true,
            objectSnap: true,
            showDimensions: true,
          };
        }
      }
    } catch {
      // Fall back to sample plan if storage is unavailable
    }
  }

  return {
    planName: SAMPLE_PLAN_NAME,
    past: [],
    present: SAMPLE_FLOOR_PLAN,
    future: [],
    activeTool: 'select',
    selectedIds: [],
    snapToGrid: true,
    objectSnap: true,
    showDimensions: true,
  };
}

export function useFloorPlanStore() {
  const [state, dispatch] = useReducer(floorPlanReducer, undefined, () =>
    createInitialState(true)
  );

  // Debounced autosave to localStorage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          STORAGE_KEY,
          serializeFloorPlan(state.planName, state.present)
        );
      } catch {
        // Ignore quota errors
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [state.planName, state.present]);

  const selectedIdSet = new Set(state.selectedIds);
  const selectedItems = state.present.filter((i) => selectedIdSet.has(i.id));
  const selectedItem = selectedItems.length === 1 ? selectedItems[0] : null;

  const setTool = useCallback((tool: ToolType) => dispatch({ type: 'SET_TOOL', tool }), []);
  const selectItem = useCallback((id: string | null) => dispatch({ type: 'SELECT_ITEM', id }), []);
  const selectItems = useCallback((ids: string[]) => dispatch({ type: 'SELECT_ITEMS', ids }), []);
  const toggleSelectItem = useCallback(
    (id: string) => dispatch({ type: 'TOGGLE_SELECT_ITEM', id }),
    []
  );
  const addSelectItems = useCallback(
    (ids: string[]) => dispatch({ type: 'ADD_SELECT_ITEMS', ids }),
    []
  );
  const selectAll = useCallback(() => dispatch({ type: 'SELECT_ALL' }), []);
  const setPlanName = useCallback((name: string) => dispatch({ type: 'SET_PLAN_NAME', name }), []);
  const toggleSnap = useCallback(() => dispatch({ type: 'TOGGLE_SNAP' }), []);
  const toggleObjectSnap = useCallback(() => dispatch({ type: 'TOGGLE_OBJECT_SNAP' }), []);
  const toggleDimensions = useCallback(() => dispatch({ type: 'TOGGLE_DIMENSIONS' }), []);
  const addItem = useCallback(
    (item: FloorPlanItem, select = false) => dispatch({ type: 'ADD_ITEM', item, select }),
    []
  );
  const updateItemCommit = useCallback(
    (id: string, updater: (item: FloorPlanItem) => FloorPlanItem) =>
      dispatch({ type: 'UPDATE_ITEM_COMMIT', id, updater }),
    []
  );
  const updateItemLive = useCallback(
    (id: string, updater: (item: FloorPlanItem) => FloorPlanItem) =>
      dispatch({ type: 'UPDATE_ITEM_LIVE', id, updater }),
    []
  );
  const replaceItemsLive = useCallback(
    (items: FloorPlanItem[]) => dispatch({ type: 'REPLACE_ITEMS_LIVE', items }),
    []
  );
  const translateItemsCommit = useCallback(
    (ids: string[], dx: number, dy: number) =>
      dispatch({ type: 'TRANSLATE_ITEMS_COMMIT', ids, dx, dy }),
    []
  );
  const commitLiveSnapshot = useCallback(
    (beforeItems: FloorPlanItem[]) =>
      dispatch({ type: 'COMMIT_LIVE_SNAPSHOT', beforeItems }),
    []
  );
  const deleteItem = useCallback((id: string) => dispatch({ type: 'DELETE_ITEM', id }), []);
  const deleteItems = useCallback((ids: string[]) => dispatch({ type: 'DELETE_ITEMS', ids }), []);
  const duplicateItem = useCallback((id: string) => dispatch({ type: 'DUPLICATE_ITEM', id }), []);
  const duplicateItems = useCallback(
    (ids: string[]) => dispatch({ type: 'DUPLICATE_ITEMS', ids }),
    []
  );
  const rotateItem = useCallback(
    (id: string, deltaDeg: number) => dispatch({ type: 'ROTATE_ITEM', id, deltaDeg }),
    []
  );
  const rotateItems = useCallback(
    (ids: string[], deltaDeg: number, pivot?: Point2D) =>
      dispatch({ type: 'ROTATE_ITEMS', ids, deltaDeg, pivot }),
    []
  );
  const undo = useCallback(() => dispatch({ type: 'UNDO' }), []);
  const redo = useCallback(() => dispatch({ type: 'REDO' }), []);
  const loadPlan = useCallback(
    (name: string, items: FloorPlanItem[]) => dispatch({ type: 'LOAD_PLAN', name, items }),
    []
  );
  const clearPlan = useCallback(() => dispatch({ type: 'CLEAR_PLAN' }), []);
  const loadSample = useCallback(() => dispatch({ type: 'LOAD_SAMPLE' }), []);

  return {
    state,
    items: state.present,
    selectedIds: state.selectedIds,
    selectedItems,
    selectedItem,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    setTool,
    selectItem,
    selectItems,
    toggleSelectItem,
    addSelectItems,
    selectAll,
    setPlanName,
    toggleSnap,
    toggleObjectSnap,
    toggleDimensions,
    addItem,
    updateItemCommit,
    updateItemLive,
    replaceItemsLive,
    translateItemsCommit,
    commitLiveSnapshot,
    deleteItem,
    deleteItems,
    duplicateItem,
    duplicateItems,
    rotateItem,
    rotateItems,
    undo,
    redo,
    loadPlan,
    clearPlan,
    loadSample,
  };
}
