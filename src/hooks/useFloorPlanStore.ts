import { useCallback, useEffect, useReducer } from 'react';
import { SAMPLE_FLOOR_PLAN, SAMPLE_PLAN_NAME } from '../data/samplePlan';
import type { FloorPlanItem, ToolType } from '../types/floorplan';
import {
  createId,
  getWallAngleDeg,
  getWallLength,
  normalizeAngle,
  rotatePolygon,
  translatePolygon,
  updateWallByLengthAndAngle,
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
  selectedId: string | null;
  snapToGrid: boolean;
  showDimensions: boolean;
}

export type FloorPlanAction =
  | { type: 'SET_TOOL'; tool: ToolType }
  | { type: 'SELECT_ITEM'; id: string | null }
  | { type: 'SET_PLAN_NAME'; name: string }
  | { type: 'TOGGLE_SNAP' }
  | { type: 'TOGGLE_DIMENSIONS' }
  | { type: 'ADD_ITEM'; item: FloorPlanItem; select?: boolean }
  | { type: 'UPDATE_ITEM_COMMIT'; id: string; updater: (item: FloorPlanItem) => FloorPlanItem }
  | { type: 'UPDATE_ITEM_LIVE'; id: string; updater: (item: FloorPlanItem) => FloorPlanItem }
  | { type: 'COMMIT_LIVE_SNAPSHOT'; beforeItems: FloorPlanItem[] }
  | { type: 'DELETE_ITEM'; id: string }
  | { type: 'DUPLICATE_ITEM'; id: string }
  | { type: 'ROTATE_ITEM'; id: string; deltaDeg: number }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'LOAD_PLAN'; name: string; items: FloorPlanItem[] }
  | { type: 'CLEAR_PLAN' }
  | { type: 'LOAD_SAMPLE' };

function pushHistory(
  state: FloorPlanState,
  nextItems: FloorPlanItem[],
  selectedId: string | null = state.selectedId
): FloorPlanState {
  const nextPast = [...state.past, state.present].slice(-MAX_HISTORY);
  return {
    ...state,
    past: nextPast,
    present: nextItems,
    future: [],
    selectedId,
  };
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
        selectedId: action.tool === 'select' ? state.selectedId : null,
      };

    case 'SELECT_ITEM':
      return {
        ...state,
        selectedId: action.id,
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
        action.select ? action.item.id : state.selectedId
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
        state.selectedId === action.id ? null : state.selectedId
      );
    }

    case 'DUPLICATE_ITEM': {
      const source = state.present.find((item) => item.id === action.id);
      if (!source) return state;
      const offset = 0.5;
      let copy: FloorPlanItem;
      if (source.type === 'wall') {
        copy = {
          ...source,
          id: createId('wall'),
          x1: source.x1 + offset,
          y1: source.y1 + offset,
          x2: source.x2 + offset,
          y2: source.y2 + offset,
        };
      } else if (source.type === 'lot-boundary') {
        copy = {
          ...source,
          id: createId('lot'),
          points: translatePolygon(source.points, offset, offset),
        };
      } else {
        copy = {
          ...source,
          id: createId(source.type),
          x: source.x + offset,
          y: source.y + offset,
        };
      }
      return pushHistory(state, [...state.present, copy], copy.id);
    }

    case 'ROTATE_ITEM': {
      let changed = false;
      const nextItems = state.present.map((item) => {
        if (item.id !== action.id) return item;
        changed = true;
        if (item.type === 'wall') {
          const nextAngle = normalizeAngle(getWallAngleDeg(item) + action.deltaDeg);
          return updateWallByLengthAndAngle(item, getWallLength(item), nextAngle);
        }
        if (item.type === 'lot-boundary') {
          return {
            ...item,
            points: rotatePolygon(item.points, action.deltaDeg),
          };
        }
        return {
          ...item,
          rotation: normalizeAngle(item.rotation + action.deltaDeg),
        };
      });
      if (!changed) return state;
      return pushHistory(state, nextItems);
    }

    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const nextPast = state.past.slice(0, -1);
      const stillSelected =
        state.selectedId && previous.some((i) => i.id === state.selectedId)
          ? state.selectedId
          : null;
      return {
        ...state,
        past: nextPast,
        present: previous,
        future: [state.present, ...state.future].slice(0, MAX_HISTORY),
        selectedId: stillSelected,
      };
    }

    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      const nextFuture = state.future.slice(1);
      const stillSelected =
        state.selectedId && next.some((i) => i.id === state.selectedId)
          ? state.selectedId
          : null;
      return {
        ...state,
        past: [...state.past, state.present].slice(-MAX_HISTORY),
        present: next,
        future: nextFuture,
        selectedId: stillSelected,
      };
    }

    case 'LOAD_PLAN':
      return {
        ...pushHistory(state, action.items, null),
        planName: action.name,
        activeTool: 'select',
      };

    case 'CLEAR_PLAN':
      return {
        ...pushHistory(state, [], null),
        planName: 'Untitled Floor Plan',
        activeTool: 'wall',
      };

    case 'LOAD_SAMPLE':
      return {
        ...pushHistory(state, SAMPLE_FLOOR_PLAN, null),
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
            selectedId: null,
            snapToGrid: true,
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
    selectedId: null,
    snapToGrid: true,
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

  const selectedItem = state.present.find((i) => i.id === state.selectedId) ?? null;

  const setTool = useCallback((tool: ToolType) => dispatch({ type: 'SET_TOOL', tool }), []);
  const selectItem = useCallback((id: string | null) => dispatch({ type: 'SELECT_ITEM', id }), []);
  const setPlanName = useCallback((name: string) => dispatch({ type: 'SET_PLAN_NAME', name }), []);
  const toggleSnap = useCallback(() => dispatch({ type: 'TOGGLE_SNAP' }), []);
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
  const commitLiveSnapshot = useCallback(
    (beforeItems: FloorPlanItem[]) =>
      dispatch({ type: 'COMMIT_LIVE_SNAPSHOT', beforeItems }),
    []
  );
  const deleteItem = useCallback((id: string) => dispatch({ type: 'DELETE_ITEM', id }), []);
  const duplicateItem = useCallback((id: string) => dispatch({ type: 'DUPLICATE_ITEM', id }), []);
  const rotateItem = useCallback(
    (id: string, deltaDeg: number) => dispatch({ type: 'ROTATE_ITEM', id, deltaDeg }),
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
    selectedItem,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    setTool,
    selectItem,
    setPlanName,
    toggleSnap,
    toggleDimensions,
    addItem,
    updateItemCommit,
    updateItemLive,
    commitLiveSnapshot,
    deleteItem,
    duplicateItem,
    rotateItem,
    undo,
    redo,
    loadPlan,
    clearPlan,
    loadSample,
  };
}
