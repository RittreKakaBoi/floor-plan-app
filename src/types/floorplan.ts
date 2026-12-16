export type ToolType =
  | 'select'
  | 'wall'
  | 'lot-boundary'
  | 'door'
  | 'window'
  | 'room-label'
  | 'furniture-bed'
  | 'furniture-table'
  | 'furniture-sofa';

export type FurnitureKind = 'bed' | 'table' | 'sofa';

export interface Point2D {
  x: number;
  y: number;
}

export interface WallItem {
  id: string;
  type: 'wall';
  x1: number; // meters
  y1: number;
  x2: number;
  y2: number;
  thickness: number; // meters, default 0.15
}

export interface LotBoundaryItem {
  id: string;
  type: 'lot-boundary';
  points: Point2D[]; // ordered polygon vertices in meters (min 3)
  label: string;
  showEdgeLengths: boolean;
  showArea: boolean;
}

export interface DoorItem {
  id: string;
  type: 'door';
  x: number; // center in meters
  y: number;
  width: number; // meters, default 0.9
  thickness: number; // meters, default 0.16
  rotation: number; // degrees 0-360
  swingDirection: 'left' | 'right';
  swingInward: boolean;
  openAngle: number; // degrees, default 90
}

export interface WindowItem {
  id: string;
  type: 'window';
  x: number; // center in meters
  y: number;
  width: number; // meters, default 1.5
  thickness: number; // meters, default 0.16
  rotation: number; // degrees
}

export interface RoomLabelItem {
  id: string;
  type: 'room-label';
  x: number; // center in meters
  y: number;
  text: string;
  sublabel: string;
  fontSize: number; // px at 100% zoom
  rotation: number; // degrees
}

export interface FurnitureItem {
  id: string;
  type: 'furniture';
  kind: FurnitureKind;
  x: number; // center in meters
  y: number;
  width: number; // meters
  height: number; // meters
  rotation: number; // degrees
  label: string;
}

export type FloorPlanItem =
  | WallItem
  | LotBoundaryItem
  | DoorItem
  | WindowItem
  | RoomLabelItem
  | FurnitureItem;

export interface FloorPlanDocument {
  version: 1;
  name: string;
  gridCellMeters: number;
  savedAt: string;
  items: FloorPlanItem[];
}

export interface FurniturePreset {
  name: string;
  width: number;
  height: number;
}

export const FURNITURE_DEFAULTS: Record<
  FurnitureKind,
  { width: number; height: number; label: string; presets: FurniturePreset[] }
> = {
  bed: {
    width: 1.6,
    height: 2.0,
    label: 'Queen Bed',
    presets: [
      { name: 'Single', width: 1.0, height: 2.0 },
      { name: 'Queen', width: 1.6, height: 2.0 },
      { name: 'King', width: 2.0, height: 2.1 },
    ],
  },
  table: {
    width: 1.6,
    height: 1.0,
    label: 'Dining Table',
    presets: [
      { name: 'Desk', width: 1.4, height: 0.7 },
      { name: '4-Seat', width: 1.5, height: 0.9 },
      { name: '6-Seat', width: 2.0, height: 1.0 },
    ],
  },
  sofa: {
    width: 2.2,
    height: 0.95,
    label: '3-Seat Sofa',
    presets: [
      { name: 'Armchair', width: 1.0, height: 0.9 },
      { name: 'Loveseat', width: 1.6, height: 0.9 },
      { name: '3-Seat', width: 2.2, height: 0.95 },
    ],
  },
};
