import type { FloorPlanDocument, FloorPlanItem } from '../types/floorplan';
import { GRID_CELL_METERS } from './geometry';

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isValidItem(raw: unknown): raw is FloorPlanItem {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id.length === 0) return false;

  switch (obj.type) {
    case 'wall':
      return (
        isFiniteNumber(obj.x1) &&
        isFiniteNumber(obj.y1) &&
        isFiniteNumber(obj.x2) &&
        isFiniteNumber(obj.y2) &&
        isFiniteNumber(obj.thickness) &&
        obj.thickness > 0
      );
    case 'lot-boundary':
      return (
        Array.isArray(obj.points) &&
        obj.points.length >= 3 &&
        obj.points.every(
          (pt) =>
            pt !== null &&
            typeof pt === 'object' &&
            isFiniteNumber((pt as Record<string, unknown>).x) &&
            isFiniteNumber((pt as Record<string, unknown>).y)
        ) &&
        typeof obj.label === 'string' &&
        typeof obj.showEdgeLengths === 'boolean' &&
        typeof obj.showArea === 'boolean' &&
        (obj.showBearings === undefined || typeof obj.showBearings === 'boolean')
      );
    case 'door':
      return (
        isFiniteNumber(obj.x) &&
        isFiniteNumber(obj.y) &&
        isFiniteNumber(obj.width) &&
        obj.width > 0 &&
        isFiniteNumber(obj.thickness) &&
        isFiniteNumber(obj.rotation) &&
        (obj.swingDirection === 'left' || obj.swingDirection === 'right') &&
        typeof obj.swingInward === 'boolean' &&
        isFiniteNumber(obj.openAngle)
      );
    case 'window':
      return (
        isFiniteNumber(obj.x) &&
        isFiniteNumber(obj.y) &&
        isFiniteNumber(obj.width) &&
        obj.width > 0 &&
        isFiniteNumber(obj.thickness) &&
        isFiniteNumber(obj.rotation)
      );
    case 'room-label':
      return (
        isFiniteNumber(obj.x) &&
        isFiniteNumber(obj.y) &&
        typeof obj.text === 'string' &&
        typeof obj.sublabel === 'string' &&
        isFiniteNumber(obj.fontSize) &&
        isFiniteNumber(obj.rotation)
      );
    case 'furniture': {
      const validKinds = new Set([
        'bed',
        'table',
        'sofa',
        'counter',
        'sink',
        'stove',
        'fridge',
        'custom',
      ]);
      const validCustomShapes =
        obj.customShapes === undefined ||
        (Array.isArray(obj.customShapes) &&
          obj.customShapes.every((s) => {
            if (!s || typeof s !== 'object') return false;
            const shape = s as Record<string, unknown>;
            if (shape.kind === 'rect') {
              return (
                isFiniteNumber(shape.x) &&
                isFiniteNumber(shape.y) &&
                isFiniteNumber(shape.w) &&
                isFiniteNumber(shape.h)
              );
            }
            if (shape.kind === 'circle') {
              return (
                isFiniteNumber(shape.cx) &&
                isFiniteNumber(shape.cy) &&
                isFiniteNumber(shape.r)
              );
            }
            if (shape.kind === 'line') {
              return (
                Array.isArray(shape.points) &&
                shape.points.length >= 4 &&
                shape.points.every(isFiniteNumber)
              );
            }
            return false;
          }));
      return (
        typeof obj.kind === 'string' &&
        validKinds.has(obj.kind) &&
        isFiniteNumber(obj.x) &&
        isFiniteNumber(obj.y) &&
        isFiniteNumber(obj.width) &&
        obj.width > 0 &&
        isFiniteNumber(obj.height) &&
        obj.height > 0 &&
        isFiniteNumber(obj.rotation) &&
        typeof obj.label === 'string' &&
        validCustomShapes &&
        (obj.generatedPrompt === undefined || typeof obj.generatedPrompt === 'string')
      );
    }
    default:
      return false;
  }
}

export function serializeFloorPlan(name: string, items: FloorPlanItem[]): string {
  const doc: FloorPlanDocument = {
    version: 1,
    name: name.trim() || 'Untitled Floor Plan',
    gridCellMeters: GRID_CELL_METERS,
    savedAt: new Date().toISOString(),
    items,
  };
  return JSON.stringify(doc, null, 2);
}

export type ParseResult =
  | { ok: true; doc: FloorPlanDocument }
  | { ok: false; error: string };

export function parseAndValidateFloorPlan(rawJson: string): ParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax. Please select a valid floor plan file.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Floor plan file must contain a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1) {
    return { ok: false, error: 'Unsupported floor plan version (expected version 1).' };
  }

  if (!Array.isArray(obj.items)) {
    return { ok: false, error: 'Floor plan file is missing an items array.' };
  }

  const validItems: FloorPlanItem[] = [];
  for (let i = 0; i < obj.items.length; i++) {
    const item = obj.items[i];
    if (!isValidItem(item)) {
      return {
        ok: false,
        error: `Invalid floor plan item at index ${i}.`,
      };
    }
    validItems.push(item);
  }

  return {
    ok: true,
    doc: {
      version: 1,
      name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Imported Plan',
      gridCellMeters: isFiniteNumber(obj.gridCellMeters) ? obj.gridCellMeters : GRID_CELL_METERS,
      savedAt: typeof obj.savedAt === 'string' ? obj.savedAt : new Date().toISOString(),
      items: validItems,
    },
  };
}

export function sanitizeFilename(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'floor-plan'
  );
}

export function downloadJsonFile(name: string, items: FloorPlanItem[]): void {
  const json = serializeFloorPlan(name, items);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${sanitizeFilename(name)}.floorplan.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
