import type { FloorPlanItem, Point2D, WallItem } from '../types/floorplan';

/** 1 meter = 80 px at 100% zoom, so 1 grid cell (0.5 m) = 40 px */
export const PIXELS_PER_METER = 80;
export const GRID_CELL_METERS = 0.5;
export const GRID_CELL_PX = PIXELS_PER_METER * GRID_CELL_METERS;

export function metersToPx(meters: number): number {
  return meters * PIXELS_PER_METER;
}

export function pxToMeters(px: number): number {
  return px / PIXELS_PER_METER;
}

export function roundToPrecision(val: number, decimals = 3): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function snapValue(val: number, step = GRID_CELL_METERS): number {
  if (step <= 0) return roundToPrecision(val);
  return roundToPrecision(Math.round(val / step) * step);
}

export function snapPointToGrid(
  point: Point2D,
  enabled: boolean,
  step = GRID_CELL_METERS
): Point2D {
  if (!enabled) {
    return { x: roundToPrecision(point.x, 2), y: roundToPrecision(point.y, 2) };
  }
  return {
    x: snapValue(point.x, step),
    y: snapValue(point.y, step),
  };
}

export function normalizeAngle(deg: number): number {
  const wrapped = ((deg % 360) + 360) % 360;
  return roundToPrecision(wrapped, 1);
}

export function getWallLength(wall: Pick<WallItem, 'x1' | 'y1' | 'x2' | 'y2'>): number {
  return roundToPrecision(Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1), 3);
}

export function getWallAngleDeg(wall: Pick<WallItem, 'x1' | 'y1' | 'x2' | 'y2'>): number {
  const rad = Math.atan2(wall.y2 - wall.y1, wall.x2 - wall.x1);
  return normalizeAngle((rad * 180) / Math.PI);
}

export function getWallMidpoint(wall: Pick<WallItem, 'x1' | 'y1' | 'x2' | 'y2'>): Point2D {
  return {
    x: roundToPrecision((wall.x1 + wall.x2) / 2, 3),
    y: roundToPrecision((wall.y1 + wall.y2) / 2, 3),
  };
}

/**
 * Updates wall endpoint (x2, y2) anchored at (x1, y1) from a target length (m) and angle (deg).
 */
export function updateWallByLengthAndAngle(
  wall: WallItem,
  lengthMeters: number,
  angleDeg: number
): WallItem {
  const clampedLength = Math.max(0.1, lengthMeters);
  const rad = (angleDeg * Math.PI) / 180;
  return {
    ...wall,
    x2: roundToPrecision(wall.x1 + Math.cos(rad) * clampedLength, 3),
    y2: roundToPrecision(wall.y1 + Math.sin(rad) * clampedLength, 3),
  };
}

/**
 * Constrains an end point to the nearest 45-degree ray from start (used when Shift is held).
 */
export function constrainWallAngle(start: Point2D, rawEnd: Point2D): Point2D {
  const dx = rawEnd.x - start.x;
  const dy = rawEnd.y - start.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return start;
  const angle = Math.atan2(dy, dx);
  const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
  return {
    x: roundToPrecision(start.x + Math.cos(snappedAngle) * dist, 3),
    y: roundToPrecision(start.y + Math.sin(snappedAngle) * dist, 3),
  };
}

/**
 * Finds the nearest existing wall endpoint within thresholdMeters for seamless corner snapping.
 */
export function findNearestWallEndpoint(
  point: Point2D,
  walls: WallItem[],
  thresholdMeters = 0.25,
  excludeWallId?: string
): Point2D | null {
  let best: Point2D | null = null;
  let bestDist = thresholdMeters;

  for (const wall of walls) {
    if (wall.id === excludeWallId) continue;
    const candidates: Point2D[] = [
      { x: wall.x1, y: wall.y1 },
      { x: wall.x2, y: wall.y2 },
    ];
    for (const c of candidates) {
      const d = Math.hypot(c.x - point.x, c.y - point.y);
      if (d <= bestDist) {
        bestDist = d;
        best = c;
      }
    }
  }
  return best;
}

export interface WallSnapResult {
  x: number;
  y: number;
  rotation: number;
  wallId: string;
  thickness: number;
}

/**
 * Projects a point onto the closest wall segment if within thresholdMeters,
 * returning aligned coordinates and wall rotation (degrees) for doors/windows.
 */
export function snapPointToNearestWall(
  point: Point2D,
  walls: WallItem[],
  thresholdMeters = 0.45,
  snapAlongWall = true
): WallSnapResult | null {
  let best: WallSnapResult | null = null;
  let bestDist = thresholdMeters;

  for (const wall of walls) {
    const vx = wall.x2 - wall.x1;
    const vy = wall.y2 - wall.y1;
    const lenSq = vx * vx + vy * vy;
    if (lenSq < 1e-6) continue;

    const len = Math.sqrt(lenSq);
    let t = ((point.x - wall.x1) * vx + (point.y - wall.y1) * vy) / lenSq;
    t = Math.max(0.05, Math.min(0.95, t));

    if (snapAlongWall) {
      const distAlong = snapValue(t * len, 0.25);
      t = Math.max(0.05, Math.min(0.95, distAlong / len));
    }

    const projX = wall.x1 + t * vx;
    const projY = wall.y1 + t * vy;
    const dist = Math.hypot(point.x - projX, point.y - projY);

    if (dist <= bestDist) {
      bestDist = dist;
      best = {
        x: roundToPrecision(projX, 3),
        y: roundToPrecision(projY, 3),
        rotation: getWallAngleDeg(wall),
        wallId: wall.id,
        thickness: Math.max(wall.thickness + 0.02, 0.16),
      };
    }
  }

  return best;
}

export interface BoundsMeters {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

/**
 * Computes axis-aligned bounding box (in meters) across all items, padded by paddingMeters.
 */
export function computePlanBounds(
  items: FloorPlanItem[],
  paddingMeters = 1.0
): BoundsMeters | null {
  if (items.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const includePoint = (x: number, y: number, r = 0) => {
    minX = Math.min(minX, x - r);
    minY = Math.min(minY, y - r);
    maxX = Math.max(maxX, x + r);
    maxY = Math.max(maxY, y + r);
  };

  for (const item of items) {
    switch (item.type) {
      case 'wall': {
        const halfT = item.thickness / 2;
        includePoint(item.x1, item.y1, halfT);
        includePoint(item.x2, item.y2, halfT);
        break;
      }
      case 'door': {
        const r = item.width;
        includePoint(item.x, item.y, r);
        break;
      }
      case 'window': {
        const r = Math.max(item.width / 2, item.thickness);
        includePoint(item.x, item.y, r);
        break;
      }
      case 'furniture': {
        const diag = Math.hypot(item.width, item.height) / 2;
        includePoint(item.x, item.y, diag);
        break;
      }
      case 'room-label': {
        includePoint(item.x, item.y, 1.0);
        break;
      }
      case 'lot-boundary': {
        for (const pt of item.points) {
          includePoint(pt.x, pt.y, 0.35);
        }
        break;
      }
    }
  }

  minX -= paddingMeters;
  minY -= paddingMeters;
  maxX += paddingMeters;
  maxY += paddingMeters;

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0.5, maxX - minX),
    height: Math.max(0.5, maxY - minY),
  };
}

/**
 * Computes area (in square meters) of a simple polygon using the Shoelace formula.
 */
export function computePolygonArea(points: Point2D[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return roundToPrecision(Math.abs(sum) / 2, 2);
}

/**
 * Computes total closed perimeter (in meters) of a polygon.
 */
export function computePolygonPerimeter(points: Point2D[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  const edgeCount = points.length >= 3 ? points.length : points.length - 1;
  for (let i = 0; i < edgeCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return roundToPrecision(total, 2);
}

/**
 * Computes the visual centroid (in meters) of a polygon.
 */
export function computePolygonCentroid(points: Point2D[]): Point2D {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length < 3) {
    const sx = points.reduce((acc, p) => acc + p.x, 0);
    const sy = points.reduce((acc, p) => acc + p.y, 0);
    return {
      x: roundToPrecision(sx / points.length, 3),
      y: roundToPrecision(sy / points.length, 3),
    };
  }

  let signedArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const cross = a.x * b.y - b.x * a.y;
    signedArea += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }

  if (Math.abs(signedArea) < 1e-6) {
    const sx = points.reduce((acc, p) => acc + p.x, 0);
    const sy = points.reduce((acc, p) => acc + p.y, 0);
    return {
      x: roundToPrecision(sx / points.length, 3),
      y: roundToPrecision(sy / points.length, 3),
    };
  }

  return {
    x: roundToPrecision(cx / (3 * signedArea), 3),
    y: roundToPrecision(cy / (3 * signedArea), 3),
  };
}

/**
 * Rotates all polygon vertices around its centroid by deltaDeg degrees.
 */
export function rotatePolygon(points: Point2D[], deltaDeg: number): Point2D[] {
  const center = computePolygonCentroid(points);
  const rad = (deltaDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return points.map((p) => {
    const dx = p.x - center.x;
    const dy = p.y - center.y;
    return {
      x: roundToPrecision(center.x + dx * cos - dy * sin, 3),
      y: roundToPrecision(center.y + dx * sin + dy * cos, 3),
    };
  });
}

/**
 * Adjusts edge i -> (i+1)%n to a target length in meters by moving its end vertex along the edge direction.
 */
export function updatePolygonEdgeLength(
  points: Point2D[],
  edgeIndex: number,
  newLengthMeters: number
): Point2D[] {
  if (points.length < 3 || edgeIndex < 0 || edgeIndex >= points.length) return points;
  const clamped = Math.max(0.2, newLengthMeters);
  const start = points[edgeIndex];
  const endIdx = (edgeIndex + 1) % points.length;
  const end = points[endIdx];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy);
  const ux = dist > 1e-6 ? dx / dist : 1;
  const uy = dist > 1e-6 ? dy / dist : 0;

  return points.map((p, idx) =>
    idx === endIdx
      ? {
          x: roundToPrecision(start.x + ux * clamped, 3),
          y: roundToPrecision(start.y + uy * clamped, 3),
        }
      : p
  );
}

/**
 * Translates all vertices of a polygon by (dx, dy) meters.
 */
export function translatePolygon(points: Point2D[], dx: number, dy: number): Point2D[] {
  return points.map((p) => ({
    x: roundToPrecision(p.x + dx, 3),
    y: roundToPrecision(p.y + dy, 3),
  }));
}

export function formatMeters(meters: number): string {
  return `${meters.toFixed(2)} m`;
}

export function formatArea(sqMeters: number): string {
  return `${sqMeters.toFixed(1)} m²`;
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}
