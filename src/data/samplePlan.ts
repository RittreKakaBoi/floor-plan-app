import type { FloorPlanItem } from '../types/floorplan';

export const SAMPLE_PLAN_NAME = 'Modern 1BR Studio';

/**
 * Clean 9.0 m x 6.5 m studio apartment layout on the 0.5 m grid.
 * Living/Dining on the left (5.5 m x 6.5 m), Bedroom on the right (3.5 m x 6.5 m).
 */
export const SAMPLE_FLOOR_PLAN: FloorPlanItem[] = [
  // Outer perimeter walls (0,0) to (9, 6.5)
  { id: 'wall_top', type: 'wall', x1: 0, y1: 0, x2: 9, y2: 0, thickness: 0.2 },
  { id: 'wall_right', type: 'wall', x1: 9, y1: 0, x2: 9, y2: 6.5, thickness: 0.2 },
  { id: 'wall_bottom', type: 'wall', x1: 9, y1: 6.5, x2: 0, y2: 6.5, thickness: 0.2 },
  { id: 'wall_left', type: 'wall', x1: 0, y1: 6.5, x2: 0, y2: 0, thickness: 0.2 },

  // Interior partition wall separating Living & Bedroom
  { id: 'wall_partition', type: 'wall', x1: 5.5, y1: 0, x2: 5.5, y2: 6.5, thickness: 0.15 },

  // Entry Door on bottom wall
  {
    id: 'door_entry',
    type: 'door',
    x: 1.5,
    y: 6.5,
    width: 0.95,
    thickness: 0.22,
    rotation: 180,
    swingDirection: 'left',
    swingInward: false,
    openAngle: 90,
  },
  // Interior Bedroom Door on partition wall
  {
    id: 'door_bedroom',
    type: 'door',
    x: 5.5,
    y: 5.0,
    width: 0.85,
    thickness: 0.17,
    rotation: 90,
    swingDirection: 'right',
    swingInward: true,
    openAngle: 90,
  },

  // Windows along north & east walls
  {
    id: 'win_living_1',
    type: 'window',
    x: 2.5,
    y: 0,
    width: 2.2,
    thickness: 0.22,
    rotation: 0,
  },
  {
    id: 'win_bedroom_n',
    type: 'window',
    x: 7.25,
    y: 0,
    width: 1.6,
    thickness: 0.22,
    rotation: 0,
  },
  {
    id: 'win_bedroom_e',
    type: 'window',
    x: 9,
    y: 3.5,
    width: 1.8,
    thickness: 0.22,
    rotation: 90,
  },

  // Furniture
  {
    id: 'furn_sofa',
    type: 'furniture',
    kind: 'sofa',
    x: 2.5,
    y: 1.5,
    width: 2.4,
    height: 0.95,
    rotation: 0,
    label: '3-Seat Sofa',
  },
  {
    id: 'furn_table',
    type: 'furniture',
    kind: 'table',
    x: 2.5,
    y: 4.0,
    width: 1.8,
    height: 1.0,
    rotation: 0,
    label: 'Dining Table',
  },
  {
    id: 'furn_bed',
    type: 'furniture',
    kind: 'bed',
    x: 7.25,
    y: 2.0,
    width: 1.8,
    height: 2.1,
    rotation: 0,
    label: 'Queen Bed',
  },

  // Room Labels
  {
    id: 'label_living',
    type: 'room-label',
    x: 2.5,
    y: 2.75,
    text: 'LIVING & DINING',
    sublabel: '35.8 m²',
    fontSize: 13,
    rotation: 0,
  },
  {
    id: 'label_bedroom',
    type: 'room-label',
    x: 7.25,
    y: 4.5,
    text: 'BEDROOM',
    sublabel: '22.8 m²',
    fontSize: 13,
    rotation: 0,
  },
];
