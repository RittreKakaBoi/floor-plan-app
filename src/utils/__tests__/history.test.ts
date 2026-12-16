import { describe, expect, it } from 'vitest';
import { createInitialState, floorPlanReducer } from '../../hooks/useFloorPlanStore';
import type { FurnitureItem } from '../../types/floorplan';

describe('floorPlanReducer undo/redo history', () => {
  const sampleBed: FurnitureItem = {
    id: 'bed_1',
    type: 'furniture',
    kind: 'bed',
    x: 2,
    y: 2,
    width: 1.6,
    height: 2.0,
    rotation: 0,
    label: 'Queen Bed',
  };

  it('tracks add, rotate, delete, undo, and redo cleanly', () => {
    let state = createInitialState(false);
    state = floorPlanReducer(state, { type: 'CLEAR_PLAN' });
    expect(state.present).toHaveLength(0);

    state = floorPlanReducer(state, { type: 'ADD_ITEM', item: sampleBed, select: true });
    expect(state.present).toHaveLength(1);
    expect(state.selectedIds).toEqual(['bed_1']);

    state = floorPlanReducer(state, { type: 'ROTATE_ITEM', id: 'bed_1', deltaDeg: 90 });
    expect((state.present[0] as FurnitureItem).rotation).toBe(90);

    // Undo rotation
    state = floorPlanReducer(state, { type: 'UNDO' });
    expect((state.present[0] as FurnitureItem).rotation).toBe(0);
    expect(state.future).toHaveLength(1);

    // Redo rotation
    state = floorPlanReducer(state, { type: 'REDO' });
    expect((state.present[0] as FurnitureItem).rotation).toBe(90);
    expect(state.future).toHaveLength(0);

    // Delete and undo
    state = floorPlanReducer(state, { type: 'DELETE_ITEM', id: 'bed_1' });
    expect(state.present).toHaveLength(0);
    expect(state.selectedIds).toEqual([]);

    state = floorPlanReducer(state, { type: 'UNDO' });
    expect(state.present).toHaveLength(1);
  });

  it('supports multi-selection toggle, batch duplicate, batch translate, and batch delete with undo', () => {
    let state = createInitialState(false);
    state = floorPlanReducer(state, { type: 'CLEAR_PLAN' });
    state = floorPlanReducer(state, { type: 'ADD_ITEM', item: sampleBed, select: true });
    state = floorPlanReducer(state, {
      type: 'ADD_ITEM',
      item: { ...sampleBed, id: 'bed_2', x: 5, y: 2 },
      select: false,
    });

    // Toggle adds second object without losing first
    state = floorPlanReducer(state, { type: 'TOGGLE_SELECT_ITEM', id: 'bed_2' });
    expect(state.selectedIds).toEqual(['bed_1', 'bed_2']);

    // Batch translate moves both cleanly
    state = floorPlanReducer(state, {
      type: 'TRANSLATE_ITEMS_COMMIT',
      ids: ['bed_1', 'bed_2'],
      dx: 1,
      dy: -0.5,
    });
    expect((state.present[0] as FurnitureItem).x).toBe(3);
    expect((state.present[1] as FurnitureItem).x).toBe(6);

    // Batch duplicate creates 2 copies and selects them
    state = floorPlanReducer(state, { type: 'DUPLICATE_ITEMS', ids: ['bed_1', 'bed_2'] });
    expect(state.present).toHaveLength(4);
    expect(state.selectedIds).toHaveLength(2);

    // Batch delete removes selected copies in one undo step
    state = floorPlanReducer(state, { type: 'DELETE_ITEMS', ids: state.selectedIds });
    expect(state.present).toHaveLength(2);
    expect(state.selectedIds).toEqual([]);

    // Undo restores both deleted copies atomically
    state = floorPlanReducer(state, { type: 'UNDO' });
    expect(state.present).toHaveLength(4);
  });

  it('clears redo future when branching with a new edit after undo', () => {
    let state = createInitialState(false);
    state = floorPlanReducer(state, { type: 'CLEAR_PLAN' });
    state = floorPlanReducer(state, { type: 'ADD_ITEM', item: sampleBed, select: true });
    state = floorPlanReducer(state, { type: 'UNDO' });
    expect(state.future).toHaveLength(1);

    state = floorPlanReducer(state, {
      type: 'ADD_ITEM',
      item: { ...sampleBed, id: 'bed_2' },
      select: true,
    });
    expect(state.future).toHaveLength(0);
    expect(state.present).toHaveLength(1);
    expect(state.present[0].id).toBe('bed_2');
  });
});
