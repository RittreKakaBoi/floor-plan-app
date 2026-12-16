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
    expect(state.selectedId).toBe('bed_1');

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
    expect(state.selectedId).toBeNull();

    state = floorPlanReducer(state, { type: 'UNDO' });
    expect(state.present).toHaveLength(1);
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
