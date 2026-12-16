import type { FloorPlanItem, LotBoundaryItem, Point2D, WallItem } from '../types/floorplan';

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

/**
 * Snaps an angle in degrees to the nearest multiple of `stepDeg` (e.g. 15°, 30°, 45°, 90°).
 * When `stepDeg <= 0`, returns the normalized angle untouched.
 */
export function snapAngleToStep(deg: number, stepDeg: number): number {
  if (!Number.isFinite(stepDeg) || stepDeg <= 0) {
    return normalizeAngle(deg);
  }
  return normalizeAngle(Math.round(deg / stepDeg) * stepDeg);
}

/**
 * Generates an array of snap angles [0, step, 2*step, ...] in [0, 360) for Konva Transformer.
 */
export function getRotationSnapArray(stepDeg: number): number[] {
  if (!Number.isFinite(stepDeg) || stepDeg <= 0) return [];
  const snaps: number[] = [];
  for (let a = 0; a < 360; a += stepDeg) {
    snaps.push(roundToPrecision(a, 2));
  }
  return snaps;
}

/**
 * Returns the primary orientation angle (0–360°) of a single floor plan item, or null for polygons.
 */
export function getItemPrimaryAngleDeg(item: FloorPlanItem): number | null {
  switch (item.type) {
    case 'wall':
      return getWallAngleDeg(item);
    case 'door':
    case 'window':
    case 'room-label':
    case 'furniture':
      return normalizeAngle(item.rotation);
    case 'lot-boundary':
      return null;
  }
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
 * Resolves a drafted segment endpoint from optional manual length (m) and/or angle (deg)
 * overrides, falling back to the pointer endpoint for whichever value is unlocked.
 */
export function resolveDraftEndpoint(
  start: Point2D,
  pointerEnd: Point2D,
  manualLength: number | null,
  manualAngleDeg: number | null
): Point2D {
  const dx = pointerEnd.x - start.x;
  const dy = pointerEnd.y - start.y;
  const pointerDist = Math.hypot(dx, dy);
  const pointerAngleRad = pointerDist > 1e-6 ? Math.atan2(dy, dx) : 0;

  const hasLen = manualLength !== null && Number.isFinite(manualLength) && manualLength > 0;
  const hasAng = manualAngleDeg !== null && Number.isFinite(manualAngleDeg);

  if (!hasLen && !hasAng) {
    return pointerEnd;
  }

  const dist = hasLen ? manualLength : pointerDist;
  const angleRad = hasAng ? (manualAngleDeg * Math.PI) / 180 : pointerAngleRad;

  return {
    x: roundToPrecision(start.x + Math.cos(angleRad) * dist, 3),
    y: roundToPrecision(start.y + Math.sin(angleRad) * dist, 3),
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
  return `${sqMeters.toLocaleString('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} m²`;
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

/* -------------------------------------------------------------------------- */
/* AutoCAD-Style Smart Object Snap (OSNAP) & Alignment Tracking Engine        */
/* -------------------------------------------------------------------------- */

export type SnapKind =
  | 'endpoint'
  | 'intersection'
  | 'midpoint'
  | 'perpendicular'
  | 'nearest-wall'
  | 'nearest-lot'
  | 'extension'
  | 'alignment'
  | 'grid'
  | 'none';

export interface SnapGuideLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface SnapReferenceDimension {
  /** Reference origin point (e.g. an endpoint of the previous wall) in meters */
  x1: number;
  y1: number;
  /** Target point (e.g. snapped cursor point) in meters */
  x2: number;
  y2: number;
  /** Distance in meters */
  lengthMeters: number;
  /** 'primary' highlights the closer / direct wall-end distance; 'secondary' shows the opposite end span */
  emphasis: 'primary' | 'secondary';
  /** 'along-wall' offsets cleanly off the wall face with witness ticks; 'extension' sits along a dashed tracking line */
  style: 'along-wall' | 'extension';
}

export interface SnapResult {
  point: Point2D;
  kind: SnapKind;
  label?: string;
  guides: SnapGuideLine[];
  edgeAngleDeg?: number;
  /** Live measurement guides from the ends of the previous/host wall */
  referenceDimensions?: SnapReferenceDimension[];
}

export interface ExtensionAxis {
  origin: Point2D;
  angleRad: number;
}

export interface SmartSnapOptions {
  walls: WallItem[];
  lotBoundaries?: LotBoundaryItem[];
  /** Active segment start point (enables Perpendicular drops & Shift ray intersections) */
  anchor?: Point2D | null;
  /** Original line axis when dragging an endpoint to extend/shorten cleanly along its own direction */
  extensionAxis?: ExtensionAxis | null;
  excludeWallId?: string;
  excludeLotId?: string;
  gridSnap: boolean;
  objectSnap: boolean;
  disableAll?: boolean;
  shiftConstrain?: boolean;
  /** Current viewport scale to keep snap aperture consistent in screen pixels */
  scale?: number;
}

interface SnapSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  source: 'wall' | 'lot';
}

function pointsClose(a: Point2D, b: Point2D, eps = 0.02): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) <= eps;
}

function isSameSpan(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  return (
    (pointsClose(a1, b1) && pointsClose(a2, b2)) ||
    (pointsClose(a1, b2) && pointsClose(a2, b1))
  );
}

/**
 * Builds offset measurement guides from both endpoints of `seg` to `pt` lying along `seg`.
 * Skips any span shorter than 0.05 m or duplicating the active `anchor -> pt` wall draft.
 */
function buildSegmentEndDimensions(
  pt: Point2D,
  seg: Pick<SnapSegment, 'x1' | 'y1' | 'x2' | 'y2'>,
  anchor?: Point2D | null
): SnapReferenceDimension[] {
  const endA: Point2D = { x: seg.x1, y: seg.y1 };
  const endB: Point2D = { x: seg.x2, y: seg.y2 };
  const dA = roundToPrecision(Math.hypot(pt.x - endA.x, pt.y - endA.y), 3);
  const dB = roundToPrecision(Math.hypot(pt.x - endB.x, pt.y - endB.y), 3);

  const dims: SnapReferenceDimension[] = [];
  const skipA = Boolean(anchor && isSameSpan(endA, pt, anchor, pt));
  const skipB = Boolean(anchor && isSameSpan(endB, pt, anchor, pt));

  if (dA >= 0.05 && !skipA) {
    dims.push({
      x1: endA.x,
      y1: endA.y,
      x2: pt.x,
      y2: pt.y,
      lengthMeters: dA,
      emphasis: dA <= dB || skipB ? 'primary' : 'secondary',
      style: 'along-wall',
    });
  }
  if (dB >= 0.05 && !skipB) {
    dims.push({
      x1: pt.x,
      y1: pt.y,
      x2: endB.x,
      y2: endB.y,
      lengthMeters: dB,
      emphasis: dB < dA || skipA ? 'primary' : 'secondary',
      style: 'along-wall',
    });
  }
  return dims;
}

/**
 * If `pt` lies strictly along an existing wall (between its two endpoints), returns
 * measurement guides from both endpoints of that host wall to `pt`.
 */
export function getHostWallEndDimensions(
  pt: Point2D,
  walls: WallItem[],
  excludeWallId?: string
): SnapReferenceDimension[] {
  let bestWall: WallItem | null = null;
  let bestDist = 0.04;
  for (const w of walls) {
    if (w.id === excludeWallId) continue;
    const seg: SnapSegment = { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, source: 'wall' };
    const proj = projectPointOntoSegment(pt, seg);
    if (proj.dist <= bestDist && proj.t > 0.01 && proj.t < 0.99) {
      bestDist = proj.dist;
      bestWall = w;
    }
  }
  if (!bestWall) return [];
  return buildSegmentEndDimensions(pt, bestWall);
}

function collectSnapSegments(
  walls: WallItem[],
  lotBoundaries: LotBoundaryItem[],
  excludeWallId?: string,
  excludeLotId?: string
): SnapSegment[] {
  const segs: SnapSegment[] = [];
  for (const w of walls) {
    if (w.id === excludeWallId) continue;
    if (Math.hypot(w.x2 - w.x1, w.y2 - w.y1) < 1e-4) continue;
    segs.push({ x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, source: 'wall' });
  }
  for (const lot of lotBoundaries) {
    if (lot.id === excludeLotId || lot.points.length < 3) continue;
    for (let i = 0; i < lot.points.length; i++) {
      const a = lot.points[i];
      const b = lot.points[(i + 1) % lot.points.length];
      if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-4) continue;
      segs.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, source: 'lot' });
    }
  }
  return segs;
}

function segmentIntersection(a: SnapSegment, b: SnapSegment): Point2D | null {
  const d = (a.x1 - a.x2) * (b.y1 - b.y2) - (a.y1 - a.y2) * (b.x1 - b.x2);
  if (Math.abs(d) < 1e-6) return null;
  const t = ((a.x1 - b.x1) * (b.y1 - b.y2) - (a.y1 - b.y1) * (b.x1 - b.x2)) / d;
  const u = -((a.x1 - a.x2) * (a.y1 - b.y1) - (a.y1 - a.y2) * (a.x1 - b.x1)) / d;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return {
      x: roundToPrecision(a.x1 + t * (a.x2 - a.x1), 3),
      y: roundToPrecision(a.y1 + t * (a.y2 - a.y1), 3),
    };
  }
  return null;
}

function projectPointOntoSegment(
  pt: Point2D,
  seg: SnapSegment
): { point: Point2D; t: number; dist: number; angleDeg: number } {
  const vx = seg.x2 - seg.x1;
  const vy = seg.y2 - seg.y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-8) {
    return {
      point: { x: seg.x1, y: seg.y1 },
      t: 0,
      dist: Math.hypot(pt.x - seg.x1, pt.y - seg.y1),
      angleDeg: 0,
    };
  }
  const rawT = ((pt.x - seg.x1) * vx + (pt.y - seg.y1) * vy) / lenSq;
  const t = Math.max(0, Math.min(1, rawT));
  const px = seg.x1 + t * vx;
  const py = seg.y1 + t * vy;
  return {
    point: { x: roundToPrecision(px, 3), y: roundToPrecision(py, 3) },
    t,
    dist: Math.hypot(pt.x - px, pt.y - py),
    angleDeg: normalizeAngle((Math.atan2(vy, vx) * 180) / Math.PI),
  };
}

/**
 * Intersects an infinite ray starting at `origin` along `dir` with segment `seg`.
 */
function raySegmentIntersection(
  origin: Point2D,
  dir: Point2D,
  seg: SnapSegment
): Point2D | null {
  const r2x = origin.x + dir.x;
  const r2y = origin.y + dir.y;
  const d = (origin.x - r2x) * (seg.y1 - seg.y2) - (origin.y - r2y) * (seg.x1 - seg.x2);
  if (Math.abs(d) < 1e-6) return null;
  const t = ((origin.x - seg.x1) * (seg.y1 - seg.y2) - (origin.y - seg.y1) * (seg.x1 - seg.x2)) / d;
  const u = -((origin.x - r2x) * (origin.y - seg.y1) - (origin.y - r2y) * (origin.x - seg.x1)) / d;
  if (t > 0.05 && u >= 0 && u <= 1) {
    return {
      x: roundToPrecision(origin.x + t * dir.x, 3),
      y: roundToPrecision(origin.y + t * dir.y, 3),
    };
  }
  return null;
}

/**
 * AutoCAD-style Smart Snap resolver.
 * Priority:
 * 1. Endpoint (wall corners & lot vertices)
 * 2. Intersection (crossing walls/edges or Shift-constrained ray meeting a wall)
 * 3. Midpoint (exact wall or lot edge midpoints)
 * 4. Perpendicular (90° drop from active anchor onto a nearby wall/edge)
 * 5. Nearest On Wall / On Lot (immediate continuous snap anywhere along existing walls)
 * 6. Collinear Extension (dragged extensionAxis or collinear tracking off angled walls)
 * 7. Alignment Tracking (AutoCAD OTRACK horizontal/vertical guides from existing corners)
 * 8. Grid Snap (0.5 m cells)
 */
export function resolveSmartSnap(rawPt: Point2D, options: SmartSnapOptions): SnapResult {
  const {
    walls,
    lotBoundaries = [],
    anchor = null,
    extensionAxis = null,
    excludeWallId,
    excludeLotId,
    gridSnap,
    objectSnap,
    disableAll = false,
    shiftConstrain = false,
    scale = 1,
  } = options;

  // Apply 45°/90° polar angle constraint first if Shift is held
  const workingPt =
    shiftConstrain && anchor ? constrainWallAngle(anchor, rawPt) : rawPt;

  if (disableAll) {
    return {
      point: { x: roundToPrecision(workingPt.x, 2), y: roundToPrecision(workingPt.y, 2) },
      kind: 'none',
      guides: [],
    };
  }

  // Pixel-consistent snap aperture (~22px on screen, bounded sensibly in meters)
  const aperture = Math.max(0.16, Math.min(0.45, 22 / (PIXELS_PER_METER * Math.max(0.25, scale))));

  if (objectSnap) {
    const segments = collectSnapSegments(walls, lotBoundaries, excludeWallId, excludeLotId);

    // Collect unique endpoints for Endpoint & Alignment checks
    const endpoints: Point2D[] = [];
    for (const seg of segments) {
      endpoints.push({ x: seg.x1, y: seg.y1 }, { x: seg.x2, y: seg.y2 });
    }

    // 1. ENDPOINT SNAP
    let bestEnd: Point2D | null = null;
    let bestEndDist = aperture;
    for (const ep of endpoints) {
      const d = Math.hypot(ep.x - workingPt.x, ep.y - workingPt.y);
      if (d <= bestEndDist) {
        bestEndDist = d;
        bestEnd = ep;
      }
    }
    if (bestEnd) {
      return {
        point: bestEnd,
        kind: 'endpoint',
        label: 'Endpoint',
        guides: [],
      };
    }

    // 2. INTERSECTION SNAP (wall-to-wall crossings, Shift ray hits, OR collinear extension ray hits)
    let bestInter: { pt: Point2D; guide?: SnapGuideLine; seg?: SnapSegment } | null = null;
    let bestInterDist = aperture;
    for (let i = 0; i < segments.length; i++) {
      for (let j = i + 1; j < segments.length; j++) {
        const hit = segmentIntersection(segments[i], segments[j]);
        if (!hit) continue;
        const d = Math.hypot(hit.x - workingPt.x, hit.y - workingPt.y);
        if (d <= bestInterDist) {
          bestInterDist = d;
          bestInter = { pt: hit, seg: segments[i] };
        }
      }
    }
    if (shiftConstrain && anchor) {
      const rdx = workingPt.x - anchor.x;
      const rdy = workingPt.y - anchor.y;
      const rlen = Math.hypot(rdx, rdy);
      if (rlen > 1e-4) {
        const dir = { x: rdx / rlen, y: rdy / rlen };
        for (const seg of segments) {
          const hit = raySegmentIntersection(anchor, dir, seg);
          if (!hit) continue;
          const d = Math.hypot(hit.x - workingPt.x, hit.y - workingPt.y);
          if (d <= bestInterDist) {
            bestInterDist = d;
            bestInter = { pt: hit, seg };
          }
        }
      }
    }
    if (extensionAxis) {
      const dir = { x: Math.cos(extensionAxis.angleRad), y: Math.sin(extensionAxis.angleRad) };
      for (const seg of segments) {
        const hit = raySegmentIntersection(extensionAxis.origin, dir, seg);
        if (!hit) continue;
        const d = Math.hypot(hit.x - workingPt.x, hit.y - workingPt.y);
        if (d <= bestInterDist) {
          bestInterDist = d;
          bestInter = {
            pt: hit,
            seg,
            guide: {
              x1: extensionAxis.origin.x,
              y1: extensionAxis.origin.y,
              x2: hit.x,
              y2: hit.y,
            },
          };
        }
      }
    }
    if (bestInter) {
      return {
        point: bestInter.pt,
        kind: 'intersection',
        label: 'Intersection',
        guides: bestInter.guide ? [bestInter.guide] : [],
        referenceDimensions: bestInter.seg
          ? buildSegmentEndDimensions(bestInter.pt, bestInter.seg, anchor)
          : undefined,
      };
    }

    // 3. MIDPOINT SNAP
    let bestMid: { pt: Point2D; angleDeg: number; seg: SnapSegment } | null = null;
    let bestMidDist = aperture * 0.9;
    for (const seg of segments) {
      const mx = roundToPrecision((seg.x1 + seg.x2) / 2, 3);
      const my = roundToPrecision((seg.y1 + seg.y2) / 2, 3);
      const d = Math.hypot(mx - workingPt.x, my - workingPt.y);
      if (d <= bestMidDist) {
        bestMidDist = d;
        bestMid = {
          pt: { x: mx, y: my },
          angleDeg: normalizeAngle((Math.atan2(seg.y2 - seg.y1, seg.x2 - seg.x1) * 180) / Math.PI),
          seg,
        };
      }
    }
    if (bestMid) {
      return {
        point: bestMid.pt,
        kind: 'midpoint',
        label: 'Midpoint',
        guides: [],
        edgeAngleDeg: bestMid.angleDeg,
        referenceDimensions: buildSegmentEndDimensions(bestMid.pt, bestMid.seg, anchor),
      };
    }

    // 4. PERPENDICULAR SNAP (90° foot from active anchor onto an existing wall/lot edge)
    if (anchor) {
      let bestPerp: { pt: Point2D; angleDeg: number; seg: SnapSegment } | null = null;
      let bestPerpDist = aperture * 1.15;
      for (const seg of segments) {
        const proj = projectPointOntoSegment(anchor, seg);
        // Must fall strictly along the interior of the segment and away from the anchor itself
        if (proj.t < 0.02 || proj.t > 0.98) continue;
        if (Math.hypot(proj.point.x - anchor.x, proj.point.y - anchor.y) < 0.2) continue;
        const dToCursor = Math.hypot(proj.point.x - workingPt.x, proj.point.y - workingPt.y);
        if (dToCursor <= bestPerpDist) {
          bestPerpDist = dToCursor;
          bestPerp = { pt: proj.point, angleDeg: proj.angleDeg, seg };
        }
      }
      if (bestPerp) {
        return {
          point: bestPerp.pt,
          kind: 'perpendicular',
          label: 'Perpendicular',
          guides: [
            {
              x1: anchor.x,
              y1: anchor.y,
              x2: bestPerp.pt.x,
              y2: bestPerp.pt.y,
            },
          ],
          edgeAngleDeg: bestPerp.angleDeg,
          referenceDimensions: buildSegmentEndDimensions(bestPerp.pt, bestPerp.seg, anchor),
        };
      }
    }

    // 5. NEAREST ON WALL / ON LOT SNAP (immediate continuous snap anywhere along existing walls)
    let bestNear: { pt: Point2D; source: 'wall' | 'lot'; angleDeg: number; seg: SnapSegment } | null = null;
    let bestNearDist = aperture * 1.15;
    for (const seg of segments) {
      const proj = projectPointOntoSegment(workingPt, seg);
      if (proj.dist <= bestNearDist) {
        bestNearDist = proj.dist;
        bestNear = { pt: proj.point, source: seg.source, angleDeg: proj.angleDeg, seg };
      }
    }
    if (bestNear) {
      return {
        point: bestNear.pt,
        kind: bestNear.source === 'wall' ? 'nearest-wall' : 'nearest-lot',
        label: bestNear.source === 'wall' ? 'On Wall' : 'On Lot',
        guides: [],
        edgeAngleDeg: bestNear.angleDeg,
        referenceDimensions: buildSegmentEndDimensions(bestNear.pt, bestNear.seg, anchor),
      };
    }

    // 6. COLLINEAR EXTENSION / SHORTEN LOCK (keeps dragged wall straight along its original axis)
    if (extensionAxis && !shiftConstrain) {
      const ux = Math.cos(extensionAxis.angleRad);
      const uy = Math.sin(extensionAxis.angleRad);
      const dx = workingPt.x - extensionAxis.origin.x;
      const dy = workingPt.y - extensionAxis.origin.y;
      const along = dx * ux + dy * uy;
      const perpDist = Math.abs(-dx * uy + dy * ux);

      if (along >= 0.2 && perpDist <= aperture * 0.95) {
        const snappedLen = gridSnap ? Math.max(0.25, snapValue(along, 0.25)) : roundToPrecision(along, 2);
        const pt: Point2D = {
          x: roundToPrecision(extensionAxis.origin.x + ux * snappedLen, 3),
          y: roundToPrecision(extensionAxis.origin.y + uy * snappedLen, 3),
        };
        return {
          point: pt,
          kind: 'extension',
          label: 'Extend',
          guides: [
            {
              x1: extensionAxis.origin.x,
              y1: extensionAxis.origin.y,
              x2: pt.x,
              y2: pt.y,
            },
          ],
          edgeAngleDeg: normalizeAngle((extensionAxis.angleRad * 180) / Math.PI),
        };
      }
    }

    // 7. COLLINEAR EXTENSION OFF EXISTING ANGLED WALLS (for non-orthogonal previous walls)
    const trackThreshold = aperture * 0.72;
    if (!shiftConstrain) {
      let bestExt: {
        pt: Point2D;
        origin: Point2D;
        distFromEnd: number;
        perpDist: number;
        angleDeg: number;
      } | null = null;

      for (const seg of segments) {
        if (seg.source !== 'wall') continue;
        const vx = seg.x2 - seg.x1;
        const vy = seg.y2 - seg.y1;
        const segLen = Math.hypot(vx, vy);
        if (segLen < 1e-4) continue;
        // Skip axis-aligned walls (handled by Alignment Tracking below)
        if (Math.abs(vx) < 1e-3 || Math.abs(vy) < 1e-3) continue;

        const ux = vx / segLen;
        const uy = vy / segLen;
        const dx = workingPt.x - seg.x1;
        const dy = workingPt.y - seg.y1;
        const along = dx * ux + dy * uy;
        const perpDist = Math.abs(-dx * uy + dy * ux);
        if (perpDist > trackThreshold) continue;

        // Only outside the segment beyond either endpoint
        if (along > segLen + 0.05 || along < -0.05) {
          const fromEnd2 = along > segLen;
          const origin: Point2D = fromEnd2 ? { x: seg.x2, y: seg.y2 } : { x: seg.x1, y: seg.y1 };
          const rawDist = fromEnd2 ? along - segLen : -along;
          if (rawDist > 50) continue;
          const snappedDist = gridSnap
            ? Math.max(0.25, snapValue(rawDist, 0.25))
            : roundToPrecision(rawDist, 2);
          const dirSign = fromEnd2 ? 1 : -1;
          const pt: Point2D = {
            x: roundToPrecision(origin.x + ux * dirSign * snappedDist, 3),
            y: roundToPrecision(origin.y + uy * dirSign * snappedDist, 3),
          };
          if (!bestExt || perpDist < bestExt.perpDist) {
            bestExt = {
              pt,
              origin,
              distFromEnd: snappedDist,
              perpDist,
              angleDeg: normalizeAngle((Math.atan2(vy, vx) * 180) / Math.PI),
            };
          }
        }
      }

      if (bestExt) {
        const isSameAsDraft = Boolean(anchor && isSameSpan(bestExt.origin, bestExt.pt, anchor, bestExt.pt));
        return {
          point: bestExt.pt,
          kind: 'extension',
          label: 'Extend',
          guides: [
            {
              x1: bestExt.origin.x,
              y1: bestExt.origin.y,
              x2: bestExt.pt.x,
              y2: bestExt.pt.y,
            },
          ],
          edgeAngleDeg: bestExt.angleDeg,
          referenceDimensions: isSameAsDraft
            ? undefined
            : [
                {
                  x1: bestExt.origin.x,
                  y1: bestExt.origin.y,
                  x2: bestExt.pt.x,
                  y2: bestExt.pt.y,
                  lengthMeters: bestExt.distFromEnd,
                  emphasis: 'primary',
                  style: 'extension',
                },
              ],
        };
      }
    }

    // 8. ORTHOGONAL ALIGNMENT TRACKING (AutoCAD OTRACK horizontal/vertical extension guides)
    let alignXRef: Point2D | null = null;
    let bestDx = trackThreshold;
    let bestAlignXSpan = Infinity;
    let alignYRef: Point2D | null = null;
    let bestDy = trackThreshold;
    let bestAlignYSpan = Infinity;

    const trackingCandidates = anchor ? [...endpoints, anchor] : endpoints;
    for (const ref of trackingCandidates) {
      const dx = Math.abs(workingPt.x - ref.x);
      const dy = Math.abs(workingPt.y - ref.y);
      // Only align X when separated along Y, preferring the nearest wall endpoint on ties
      if (dx <= trackThreshold && dy > 0.15) {
        if (dx < bestDx - 0.01 || (Math.abs(dx - bestDx) <= 0.01 && dy < bestAlignXSpan)) {
          bestDx = dx;
          bestAlignXSpan = dy;
          alignXRef = ref;
        }
      }
      // Only align Y when separated along X, preferring the nearest wall endpoint on ties
      if (dy <= trackThreshold && dx > 0.15) {
        if (dy < bestDy - 0.01 || (Math.abs(dy - bestDy) <= 0.01 && dx < bestAlignYSpan)) {
          bestDy = dy;
          bestAlignYSpan = dx;
          alignYRef = ref;
        }
      }
    }

    if (alignXRef || alignYRef) {
      const snappedX = alignXRef
        ? alignXRef.x
        : gridSnap
          ? snapValue(workingPt.x)
          : roundToPrecision(workingPt.x, 2);
      const snappedY = alignYRef
        ? alignYRef.y
        : gridSnap
          ? snapValue(workingPt.y)
          : roundToPrecision(workingPt.y, 2);

      const pt = { x: snappedX, y: snappedY };
      const guides: SnapGuideLine[] = [];
      const refDims: SnapReferenceDimension[] = [];
      if (alignXRef) {
        guides.push({ x1: alignXRef.x, y1: alignXRef.y, x2: pt.x, y2: pt.y });
        const len = roundToPrecision(Math.hypot(pt.x - alignXRef.x, pt.y - alignXRef.y), 3);
        const isSameAsDraft = Boolean(anchor && isSameSpan(alignXRef, pt, anchor, pt));
        if (len >= 0.05 && !isSameAsDraft) {
          refDims.push({
            x1: alignXRef.x,
            y1: alignXRef.y,
            x2: pt.x,
            y2: pt.y,
            lengthMeters: len,
            emphasis: 'primary',
            style: 'extension',
          });
        }
      }
      if (alignYRef) {
        guides.push({ x1: alignYRef.x, y1: alignYRef.y, x2: pt.x, y2: pt.y });
        const len = roundToPrecision(Math.hypot(pt.x - alignYRef.x, pt.y - alignYRef.y), 3);
        const isSameAsDraft = Boolean(anchor && isSameSpan(alignYRef, pt, anchor, pt));
        if (len >= 0.05 && !isSameAsDraft) {
          refDims.push({
            x1: alignYRef.x,
            y1: alignYRef.y,
            x2: pt.x,
            y2: pt.y,
            lengthMeters: len,
            emphasis: alignXRef ? 'secondary' : 'primary',
            style: 'extension',
          });
        }
      }
      return {
        point: pt,
        kind: 'alignment',
        label: alignXRef && alignYRef ? 'Align X/Y' : alignXRef ? 'Align X' : 'Align Y',
        guides,
        referenceDimensions: refDims.length > 0 ? refDims : undefined,
      };
    }
  }

  // 9. GRID FALLBACK (0.5 m grid cells)
  if (gridSnap) {
    return {
      point: snapPointToGrid(workingPt, true),
      kind: 'grid',
      guides: [],
    };
  }

  return {
    point: { x: roundToPrecision(workingPt.x, 2), y: roundToPrecision(workingPt.y, 2) },
    kind: 'none',
    guides: [],
  };
}

/* -------------------------------------------------------------------------- */
/* Multi-Selection Marquee Hit-Testing & Group Transform Helpers              */
/* -------------------------------------------------------------------------- */

export interface RectMeters {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function pointInRect(pt: Point2D, rect: RectMeters): boolean {
  return pt.x >= rect.minX && pt.x <= rect.maxX && pt.y >= rect.minY && pt.y <= rect.maxY;
}

function segmentsCross(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  const d = (a1.x - a2.x) * (b1.y - b2.y) - (a1.y - a2.y) * (b1.x - b2.x);
  if (Math.abs(d) < 1e-8) return false;
  const t = ((a1.x - b1.x) * (b1.y - b2.y) - (a1.y - b1.y) * (b1.x - b2.x)) / d;
  const u = -((a1.x - a2.x) * (a1.y - b1.y) - (a1.y - a2.y) * (a1.x - b1.x)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

function segmentIntersectsRect(p1: Point2D, p2: Point2D, rect: RectMeters): boolean {
  if (pointInRect(p1, rect) || pointInRect(p2, rect)) return true;
  const tl = { x: rect.minX, y: rect.minY };
  const tr = { x: rect.maxX, y: rect.minY };
  const br = { x: rect.maxX, y: rect.maxY };
  const bl = { x: rect.minX, y: rect.maxY };
  return (
    segmentsCross(p1, p2, tl, tr) ||
    segmentsCross(p1, p2, tr, br) ||
    segmentsCross(p1, p2, br, bl) ||
    segmentsCross(p1, p2, bl, tl)
  );
}

function rectsOverlap(a: RectMeters, b: RectMeters): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

function getRotatedBoxAabb(
  cx: number,
  cy: number,
  width: number,
  height: number,
  rotationDeg: number
): RectMeters {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const halfW = (width * cos + height * sin) / 2;
  const halfH = (width * sin + height * cos) / 2;
  return {
    minX: cx - halfW,
    maxX: cx + halfW,
    minY: cy - halfH,
    maxY: cy + halfH,
  };
}

/**
 * Returns IDs of all floor plan items touched or enclosed by a marquee rectangle (in meters).
 * Lot boundaries are selected only when the marquee touches a corner or boundary edge so
 * box-selecting furniture inside a lot never accidentally grabs the surrounding parcel.
 */
export function getItemsInMarquee(items: FloorPlanItem[], rawRect: RectMeters): string[] {
  const rect: RectMeters = {
    minX: Math.min(rawRect.minX, rawRect.maxX),
    maxX: Math.max(rawRect.minX, rawRect.maxX),
    minY: Math.min(rawRect.minY, rawRect.maxY),
    maxY: Math.max(rawRect.minY, rawRect.maxY),
  };

  const matched: string[] = [];

  for (const item of items) {
    switch (item.type) {
      case 'wall': {
        if (
          segmentIntersectsRect(
            { x: item.x1, y: item.y1 },
            { x: item.x2, y: item.y2 },
            rect
          )
        ) {
          matched.push(item.id);
        }
        break;
      }
      case 'lot-boundary': {
        if (item.points.length < 3) break;
        let hit = false;
        for (let i = 0; i < item.points.length; i++) {
          const a = item.points[i];
          const b = item.points[(i + 1) % item.points.length];
          if (segmentIntersectsRect(a, b, rect)) {
            hit = true;
            break;
          }
        }
        if (hit) matched.push(item.id);
        break;
      }
      case 'furniture': {
        const box = getRotatedBoxAabb(item.x, item.y, item.width, item.height, item.rotation);
        if (rectsOverlap(box, rect)) {
          matched.push(item.id);
        }
        break;
      }
      case 'door':
      case 'window': {
        const box = getRotatedBoxAabb(
          item.x,
          item.y,
          item.width,
          Math.max(item.thickness, 0.25),
          item.rotation
        );
        if (rectsOverlap(box, rect)) {
          matched.push(item.id);
        }
        break;
      }
      case 'room-label': {
        const box: RectMeters = {
          minX: item.x - 0.65,
          maxX: item.x + 0.65,
          minY: item.y - 0.3,
          maxY: item.y + 0.3,
        };
        if (rectsOverlap(box, rect)) {
          matched.push(item.id);
        }
        break;
      }
    }
  }

  return matched;
}

/**
 * Translates any floor plan item by (dx, dy) meters.
 */
export function translateFloorPlanItem(
  item: FloorPlanItem,
  dx: number,
  dy: number
): FloorPlanItem {
  if (item.type === 'wall') {
    return {
      ...item,
      x1: roundToPrecision(item.x1 + dx, 3),
      y1: roundToPrecision(item.y1 + dy, 3),
      x2: roundToPrecision(item.x2 + dx, 3),
      y2: roundToPrecision(item.y2 + dy, 3),
    };
  }
  if (item.type === 'lot-boundary') {
    return {
      ...item,
      points: translatePolygon(item.points, dx, dy),
    };
  }
  return {
    ...item,
    x: roundToPrecision(item.x + dx, 3),
    y: roundToPrecision(item.y + dy, 3),
  };
}

function rotatePointAround(pt: Point2D, center: Point2D, rad: number): Point2D {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  return {
    x: roundToPrecision(center.x + dx * cos - dy * sin, 3),
    y: roundToPrecision(center.y + dx * sin + dy * cos, 3),
  };
}

/**
 * Rotates one or more selected floor plan items rigidly around an arbitrary pivot `basePoint` (meters).
 */
export function rotateFloorPlanItemsAroundPoint(
  allItems: FloorPlanItem[],
  selectedIds: string[],
  deltaDeg: number,
  basePoint: Point2D
): FloorPlanItem[] {
  const idSet = new Set(selectedIds);
  if (idSet.size === 0 || !Number.isFinite(deltaDeg) || Math.abs(deltaDeg) < 1e-6) {
    return allItems;
  }
  const rad = (deltaDeg * Math.PI) / 180;

  return allItems.map((item) => {
    if (!idSet.has(item.id)) return item;
    if (item.type === 'wall') {
      const p1 = rotatePointAround({ x: item.x1, y: item.y1 }, basePoint, rad);
      const p2 = rotatePointAround({ x: item.x2, y: item.y2 }, basePoint, rad);
      return { ...item, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    if (item.type === 'lot-boundary') {
      return {
        ...item,
        points: item.points.map((pt) => rotatePointAround(pt, basePoint, rad)),
      };
    }
    const nextPos = rotatePointAround({ x: item.x, y: item.y }, basePoint, rad);
    return {
      ...item,
      x: nextPos.x,
      y: nextPos.y,
      rotation: normalizeAngle(item.rotation + deltaDeg),
    };
  });
}

/**
 * Rotates a group of selected floor plan items rigidly around their shared bounding-box center.
 */
export function rotateFloorPlanItemsAroundCenter(
  allItems: FloorPlanItem[],
  selectedIds: string[],
  deltaDeg: number
): FloorPlanItem[] {
  const idSet = new Set(selectedIds);
  const selected = allItems.filter((item) => idSet.has(item.id));
  if (selected.length === 0) return allItems;

  // Single-item rotation delegates cleanly to each item's own pivot
  if (selected.length === 1) {
    return allItems.map((item) => {
      if (!idSet.has(item.id)) return item;
      if (item.type === 'wall') {
        const nextAngle = normalizeAngle(getWallAngleDeg(item) + deltaDeg);
        return updateWallByLengthAndAngle(item, getWallLength(item), nextAngle);
      }
      if (item.type === 'lot-boundary') {
        return {
          ...item,
          points: rotatePolygon(item.points, deltaDeg),
        };
      }
      return {
        ...item,
        rotation: normalizeAngle(item.rotation + deltaDeg),
      };
    });
  }

  const bounds = computePlanBounds(selected, 0);
  if (!bounds) return allItems;
  const center: Point2D = {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
  };
  return rotateFloorPlanItemsAroundPoint(allItems, selectedIds, deltaDeg, center);
}

/* -------------------------------------------------------------------------- */
/* Smart Move Snap Engine (Single Object & Multi-Selection Drag Snapping)     */
/* -------------------------------------------------------------------------- */

export interface MoveSnapOptions {
  gridSnap: boolean;
  objectSnap: boolean;
  disableAll?: boolean;
  scale?: number;
  /** Grid increment in meters for unsnapped axes (default 0.5 m; 0.25 m for furniture/labels) */
  gridStep?: number;
}

export interface MoveSnapResult {
  dx: number;
  dy: number;
  snap: SnapResult | null;
}

function getItemReferenceAnchor(item: FloorPlanItem): Point2D {
  if (item.type === 'wall') return { x: item.x1, y: item.y1 };
  if (item.type === 'lot-boundary') return item.points[0] ?? { x: 0, y: 0 };
  return { x: item.x, y: item.y };
}

function getItemAabb(item: FloorPlanItem, dx: number, dy: number): RectMeters | null {
  if (item.type === 'furniture') {
    return getRotatedBoxAabb(item.x + dx, item.y + dy, item.width, item.height, item.rotation);
  }
  if (item.type === 'door' || item.type === 'window') {
    return getRotatedBoxAabb(
      item.x + dx,
      item.y + dy,
      item.width,
      Math.max(item.thickness, 0.16),
      item.rotation
    );
  }
  if (item.type === 'room-label') {
    return {
      minX: item.x + dx - 0.6,
      maxX: item.x + dx + 0.6,
      minY: item.y + dy - 0.25,
      maxY: item.y + dy + 0.25,
    };
  }
  return null;
}

/**
 * Resolves smart snapping deltas (dx, dy) when dragging one or more selected floor plan items:
 * 1. Wall/lot vertex snapping onto stationary wall/lot endpoints, midpoints, and wall faces.
 * 2. Furniture/box edge snapping flush against stationary wall faces (accounting for wall thickness)
 *    and edge-to-edge / center-aligned against stationary furniture.
 * 3. Orthogonal alignment tracking against stationary endpoints/centers.
 * 4. Clean grid-step fallback on any axis not locked by an object snap.
 */
export function resolveSmartMoveSnap(
  baseItems: FloorPlanItem[],
  movingIds: string[],
  rawDelta: { dx: number; dy: number },
  options: MoveSnapOptions
): MoveSnapResult {
  const {
    gridSnap,
    objectSnap,
    disableAll = false,
    scale = 1,
    gridStep = GRID_CELL_METERS,
  } = options;

  const movingSet = new Set(movingIds);
  const movingItems = baseItems.filter((i) => movingSet.has(i.id));
  if (movingItems.length === 0) {
    return {
      dx: roundToPrecision(rawDelta.dx, 3),
      dy: roundToPrecision(rawDelta.dy, 3),
      snap: null,
    };
  }

  if (disableAll) {
    return {
      dx: roundToPrecision(rawDelta.dx, 3),
      dy: roundToPrecision(rawDelta.dy, 3),
      snap: null,
    };
  }

  const staticItems = baseItems.filter((i) => !movingSet.has(i.id));
  const staticWalls = staticItems.filter((i): i is WallItem => i.type === 'wall');
  const staticLots = staticItems.filter((i): i is LotBoundaryItem => i.type === 'lot-boundary');
  const staticFurniture = staticItems.filter((i) => i.type === 'furniture');

  const aperture = Math.max(0.14, Math.min(0.4, 20 / (PIXELS_PER_METER * Math.max(0.25, scale))));

  if (objectSnap && staticItems.length > 0) {
    const staticSegs = collectSnapSegments(staticWalls, staticLots);
    const staticEndpoints: Point2D[] = [];
    for (const seg of staticSegs) {
      staticEndpoints.push({ x: seg.x1, y: seg.y1 }, { x: seg.x2, y: seg.y2 });
    }

    // 1. STRUCTURAL VERTEX SNAP (moving wall endpoints & lot corners -> stationary endpoints / midpoints / walls)
    const movingVertices: Point2D[] = [];
    for (const item of movingItems) {
      if (item.type === 'wall') {
        movingVertices.push(
          { x: item.x1 + rawDelta.dx, y: item.y1 + rawDelta.dy },
          { x: item.x2 + rawDelta.dx, y: item.y2 + rawDelta.dy }
        );
      } else if (item.type === 'lot-boundary') {
        for (const pt of item.points) {
          movingVertices.push({ x: pt.x + rawDelta.dx, y: pt.y + rawDelta.dy });
        }
      }
    }

    if (movingVertices.length > 0 && staticSegs.length > 0) {
      // 1a. Endpoint-to-Endpoint snap
      let bestEnd: { dx: number; dy: number; target: Point2D; dist: number } | null = null;
      for (const mv of movingVertices) {
        for (const ep of staticEndpoints) {
          const d = Math.hypot(ep.x - mv.x, ep.y - mv.y);
          if (d <= aperture && (!bestEnd || d < bestEnd.dist)) {
            bestEnd = {
              dx: roundToPrecision(rawDelta.dx + (ep.x - mv.x), 3),
              dy: roundToPrecision(rawDelta.dy + (ep.y - mv.y), 3),
              target: ep,
              dist: d,
            };
          }
        }
      }
      if (bestEnd) {
        return {
          dx: bestEnd.dx,
          dy: bestEnd.dy,
          snap: {
            point: bestEnd.target,
            kind: 'endpoint',
            label: 'Endpoint',
            guides: [],
          },
        };
      }

      // 1b. Endpoint-to-Midpoint snap
      let bestMid: { dx: number; dy: number; target: Point2D; dist: number } | null = null;
      for (const mv of movingVertices) {
        for (const seg of staticSegs) {
          const mid = {
            x: roundToPrecision((seg.x1 + seg.x2) / 2, 3),
            y: roundToPrecision((seg.y1 + seg.y2) / 2, 3),
          };
          const d = Math.hypot(mid.x - mv.x, mid.y - mv.y);
          if (d <= aperture * 0.85 && (!bestMid || d < bestMid.dist)) {
            bestMid = {
              dx: roundToPrecision(rawDelta.dx + (mid.x - mv.x), 3),
              dy: roundToPrecision(rawDelta.dy + (mid.y - mv.y), 3),
              target: mid,
              dist: d,
            };
          }
        }
      }
      if (bestMid) {
        return {
          dx: bestMid.dx,
          dy: bestMid.dy,
          snap: {
            point: bestMid.target,
            kind: 'midpoint',
            label: 'Midpoint',
            guides: [],
          },
        };
      }

      // 1c. Endpoint-to-Wall / Lot Edge snap
      let bestNear: {
        dx: number;
        dy: number;
        target: Point2D;
        dist: number;
        source: 'wall' | 'lot';
      } | null = null;
      for (const mv of movingVertices) {
        for (const seg of staticSegs) {
          const proj = projectPointOntoSegment(mv, seg);
          if (proj.dist <= aperture * 0.9 && (!bestNear || proj.dist < bestNear.dist)) {
            bestNear = {
              dx: roundToPrecision(rawDelta.dx + (proj.point.x - mv.x), 3),
              dy: roundToPrecision(rawDelta.dy + (proj.point.y - mv.y), 3),
              target: proj.point,
              dist: proj.dist,
              source: seg.source,
            };
          }
        }
      }
      if (bestNear) {
        return {
          dx: bestNear.dx,
          dy: bestNear.dy,
          snap: {
            point: bestNear.target,
            kind: bestNear.source === 'wall' ? 'nearest-wall' : 'nearest-lot',
            label: bestNear.source === 'wall' ? 'On Wall' : 'On Lot',
            guides: [],
          },
        };
      }
    }

    // 2. INDEPENDENT X & Y EDGE-FLUSH / ALIGNMENT SNAPPING (walls, furniture, labels, groups)
    interface AxisSnapCandidate {
      shift: number;
      dist: number;
      guide: SnapGuideLine;
      anchorPt: Point2D;
      kind: 'wall-flush' | 'edge' | 'align';
    }
    const bestAxis: { x: AxisSnapCandidate | null; y: AxisSnapCandidate | null } = {
      x: null,
      y: null,
    };

    const considerX = (
      shiftX: number,
      guide: SnapGuideLine,
      anchorPt: Point2D,
      kind: 'wall-flush' | 'edge' | 'align',
      priorityBias = 0
    ) => {
      const dist = Math.abs(shiftX);
      if (dist > aperture) return;
      const score = dist + priorityBias;
      const cur = bestAxis.x;
      const bestScore = cur
        ? cur.dist + (cur.kind === 'wall-flush' ? 0 : cur.kind === 'edge' ? 0.02 : 0.05)
        : Infinity;
      if (score < bestScore) {
        bestAxis.x = { shift: shiftX, dist, guide, anchorPt, kind };
      }
    };

    const considerY = (
      shiftY: number,
      guide: SnapGuideLine,
      anchorPt: Point2D,
      kind: 'wall-flush' | 'edge' | 'align',
      priorityBias = 0
    ) => {
      const dist = Math.abs(shiftY);
      if (dist > aperture) return;
      const score = dist + priorityBias;
      const cur = bestAxis.y;
      const bestScore = cur
        ? cur.dist + (cur.kind === 'wall-flush' ? 0 : cur.kind === 'edge' ? 0.02 : 0.05)
        : Infinity;
      if (score < bestScore) {
        bestAxis.y = { shift: shiftY, dist, guide, anchorPt, kind };
      }
    };

    // Collect moving boxes (furniture, labels, doors/windows)
    const movingBoxes: RectMeters[] = [];
    for (const item of movingItems) {
      const box = getItemAabb(item, rawDelta.dx, rawDelta.dy);
      if (box) movingBoxes.push(box);
    }

    const staticFurnBoxes: RectMeters[] = staticFurniture.map((f) =>
      getRotatedBoxAabb(f.x, f.y, f.width, f.height, f.rotation)
    );

    // 2a. Snap moving furniture/box edges FLUSH against axis-aligned stationary walls
    for (const mBox of movingBoxes) {
      const mCx = (mBox.minX + mBox.maxX) / 2;
      const mCy = (mBox.minY + mBox.maxY) / 2;

      for (const w of staticWalls) {
        const halfT = w.thickness / 2;
        const isHoriz = Math.abs(w.y2 - w.y1) < 0.02;
        const isVert = Math.abs(w.x2 - w.x1) < 0.02;

        if (isHoriz) {
          const wMinX = Math.min(w.x1, w.x2);
          const wMaxX = Math.max(w.x1, w.x2);
          const wY = (w.y1 + w.y2) / 2;
          // Only flush-snap if horizontally near the wall span
          if (mBox.maxX >= wMinX - 0.35 && mBox.minX <= wMaxX + 0.35) {
            const bottomFace = wY + halfT;
            const topFace = wY - halfT;
            // Moving top edge flush against bottom face of wall
            considerY(
              bottomFace - mBox.minY,
              { x1: Math.min(wMinX, mBox.minX), y1: bottomFace, x2: Math.max(wMaxX, mBox.maxX), y2: bottomFace },
              { x: mCx, y: bottomFace },
              'wall-flush',
              0
            );
            // Moving bottom edge flush against top face of wall
            considerY(
              topFace - mBox.maxY,
              { x1: Math.min(wMinX, mBox.minX), y1: topFace, x2: Math.max(wMaxX, mBox.maxX), y2: topFace },
              { x: mCx, y: topFace },
              'wall-flush',
              0
            );
          }
          // Also allow left/right edge alignment with wall endpoints
          considerX(
            wMinX - mBox.minX,
            { x1: wMinX, y1: Math.min(wY, mBox.minY), x2: wMinX, y2: Math.max(wY, mBox.maxY) },
            { x: wMinX, y: mCy },
            'align',
            0.05
          );
          considerX(
            wMaxX - mBox.maxX,
            { x1: wMaxX, y1: Math.min(wY, mBox.minY), x2: wMaxX, y2: Math.max(wY, mBox.maxY) },
            { x: wMaxX, y: mCy },
            'align',
            0.05
          );
        } else if (isVert) {
          const wMinY = Math.min(w.y1, w.y2);
          const wMaxY = Math.max(w.y1, w.y2);
          const wX = (w.x1 + w.x2) / 2;
          if (mBox.maxY >= wMinY - 0.35 && mBox.minY <= wMaxY + 0.35) {
            const rightFace = wX + halfT;
            const leftFace = wX - halfT;
            // Moving left edge flush against right face of wall
            considerX(
              rightFace - mBox.minX,
              { x1: rightFace, y1: Math.min(wMinY, mBox.minY), x2: rightFace, y2: Math.max(wMaxY, mBox.maxY) },
              { x: rightFace, y: mCy },
              'wall-flush',
              0
            );
            // Moving right edge flush against left face of wall
            considerX(
              leftFace - mBox.maxX,
              { x1: leftFace, y1: Math.min(wMinY, mBox.minY), x2: leftFace, y2: Math.max(wMaxY, mBox.maxY) },
              { x: leftFace, y: mCy },
              'wall-flush',
              0
            );
          }
          considerY(
            wMinY - mBox.minY,
            { x1: Math.min(wX, mBox.minX), y1: wMinY, x2: Math.max(wX, mBox.maxX), y2: wMinY },
            { x: mCx, y: wMinY },
            'align',
            0.05
          );
          considerY(
            wMaxY - mBox.maxY,
            { x1: Math.min(wX, mBox.minX), y1: wMaxY, x2: Math.max(wX, mBox.maxX), y2: wMaxY },
            { x: mCx, y: wMaxY },
            'align',
            0.05
          );
        }
      }

      // 2b. Edge-to-edge & flush alignment against stationary furniture blocks
      for (const sBox of staticFurnBoxes) {
        const sCx = (sBox.minX + sBox.maxX) / 2;
        const sCy = (sBox.minY + sBox.maxY) / 2;
        const yMinSpan = Math.min(mBox.minY, sBox.minY);
        const yMaxSpan = Math.max(mBox.maxY, sBox.maxY);
        const xMinSpan = Math.min(mBox.minX, sBox.minX);
        const xMaxSpan = Math.max(mBox.maxX, sBox.maxX);

        // X touching (left-to-right / right-to-left) & edge alignment (left-to-left / right-to-right / center)
        const xPairs: Array<{ shift: number; xLine: number; kind: 'edge' | 'align' }> = [
          { shift: sBox.maxX - mBox.minX, xLine: sBox.maxX, kind: 'edge' },
          { shift: sBox.minX - mBox.maxX, xLine: sBox.minX, kind: 'edge' },
          { shift: sBox.minX - mBox.minX, xLine: sBox.minX, kind: 'align' },
          { shift: sBox.maxX - mBox.maxX, xLine: sBox.maxX, kind: 'align' },
          { shift: sCx - mCx, xLine: sCx, kind: 'align' },
        ];
        for (const p of xPairs) {
          considerX(
            p.shift,
            { x1: p.xLine, y1: yMinSpan, x2: p.xLine, y2: yMaxSpan },
            { x: p.xLine, y: mCy },
            p.kind,
            p.kind === 'edge' ? 0.02 : 0.05
          );
        }

        // Y touching (top-to-bottom / bottom-to-top) & edge alignment (top-to-top / bottom-to-bottom / center)
        const yPairs: Array<{ shift: number; yLine: number; kind: 'edge' | 'align' }> = [
          { shift: sBox.maxY - mBox.minY, yLine: sBox.maxY, kind: 'edge' },
          { shift: sBox.minY - mBox.maxY, yLine: sBox.minY, kind: 'edge' },
          { shift: sBox.minY - mBox.minY, yLine: sBox.minY, kind: 'align' },
          { shift: sBox.maxY - mBox.maxY, yLine: sBox.maxY, kind: 'align' },
          { shift: sCy - mCy, yLine: sCy, kind: 'align' },
        ];
        for (const p of yPairs) {
          considerY(
            p.shift,
            { x1: xMinSpan, y1: p.yLine, x2: xMaxSpan, y2: p.yLine },
            { x: mCx, y: p.yLine },
            p.kind,
            p.kind === 'edge' ? 0.02 : 0.05
          );
        }
      }
    }

    // 2c. Orthogonal alignment tracking for moving walls/lots against stationary wall endpoints
    for (const mv of movingVertices) {
      for (const ep of staticEndpoints) {
        if (Math.abs(mv.y - ep.y) > 0.15) {
          considerX(
            ep.x - mv.x,
            { x1: ep.x, y1: ep.y, x2: ep.x, y2: mv.y },
            { x: ep.x, y: mv.y },
            'align',
            0.05
          );
        }
        if (Math.abs(mv.x - ep.x) > 0.15) {
          considerY(
            ep.y - mv.y,
            { x1: ep.x, y1: ep.y, x2: mv.x, y2: ep.y },
            { x: mv.x, y: ep.y },
            'align',
            0.05
          );
        }
      }
    }

    const snapX = bestAxis.x;
    const snapY = bestAxis.y;
    if (snapX || snapY) {
      const refAnchor = getItemReferenceAnchor(movingItems[0]);
      const finalDx = snapX
        ? roundToPrecision(rawDelta.dx + snapX.shift, 3)
        : gridSnap
          ? roundToPrecision(snapValue(refAnchor.x + rawDelta.dx, gridStep) - refAnchor.x, 3)
          : roundToPrecision(rawDelta.dx, 3);
      const finalDy = snapY
        ? roundToPrecision(rawDelta.dy + snapY.shift, 3)
        : gridSnap
          ? roundToPrecision(snapValue(refAnchor.y + rawDelta.dy, gridStep) - refAnchor.y, 3)
          : roundToPrecision(rawDelta.dy, 3);

      const guides: SnapGuideLine[] = [];
      if (snapX) guides.push(snapX.guide);
      if (snapY) guides.push(snapY.guide);

      const snapPt: Point2D =
        snapX && snapY
          ? { x: snapX.anchorPt.x, y: snapY.anchorPt.y }
          : snapX
            ? snapX.anchorPt
            : snapY!.anchorPt;

      const hasWallFlush =
        snapX?.kind === 'wall-flush' || snapY?.kind === 'wall-flush';
      const hasEdge = snapX?.kind === 'edge' || snapY?.kind === 'edge';
      const label = hasWallFlush
        ? 'Flush Wall'
        : hasEdge
          ? 'Snap Edge'
          : snapX && snapY
            ? 'Align X/Y'
            : snapX
              ? 'Align X'
              : 'Align Y';

      return {
        dx: finalDx,
        dy: finalDy,
        snap: {
          point: snapPt,
          kind: hasWallFlush ? 'nearest-wall' : 'alignment',
          label,
          guides,
        },
      };
    }
  }

  // 3. GRID FALLBACK
  if (gridSnap) {
    const refAnchor = getItemReferenceAnchor(movingItems[0]);
    const snapped = snapPointToGrid(
      { x: refAnchor.x + rawDelta.dx, y: refAnchor.y + rawDelta.dy },
      true,
      gridStep
    );
    return {
      dx: roundToPrecision(snapped.x - refAnchor.x, 3),
      dy: roundToPrecision(snapped.y - refAnchor.y, 3),
      snap: null,
    };
  }

  return {
    dx: roundToPrecision(rawDelta.dx, 3),
    dy: roundToPrecision(rawDelta.dy, 3),
    snap: null,
  };
}
