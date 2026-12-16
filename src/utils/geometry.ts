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
  return `${sqMeters.toFixed(1)} m²`;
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

export interface SnapResult {
  point: Point2D;
  kind: SnapKind;
  label?: string;
  guides: SnapGuideLine[];
  edgeAngleDeg?: number;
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
 * 6. Alignment Tracking (AutoCAD OTRACK horizontal/vertical guides from existing corners)
 * 7. Grid Snap (0.5 m cells)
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
    let bestInter: { pt: Point2D; guide?: SnapGuideLine } | null = null;
    let bestInterDist = aperture;
    for (let i = 0; i < segments.length; i++) {
      for (let j = i + 1; j < segments.length; j++) {
        const hit = segmentIntersection(segments[i], segments[j]);
        if (!hit) continue;
        const d = Math.hypot(hit.x - workingPt.x, hit.y - workingPt.y);
        if (d <= bestInterDist) {
          bestInterDist = d;
          bestInter = { pt: hit };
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
            bestInter = { pt: hit };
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
      };
    }

    // 3. MIDPOINT SNAP
    let bestMid: { pt: Point2D; angleDeg: number } | null = null;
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
      };
    }

    // 4. PERPENDICULAR SNAP (90° foot from active anchor onto an existing wall/lot edge)
    if (anchor) {
      let bestPerp: { pt: Point2D; angleDeg: number } | null = null;
      let bestPerpDist = aperture * 1.15;
      for (const seg of segments) {
        const proj = projectPointOntoSegment(anchor, seg);
        // Must fall strictly along the interior of the segment and away from the anchor itself
        if (proj.t < 0.02 || proj.t > 0.98) continue;
        if (Math.hypot(proj.point.x - anchor.x, proj.point.y - anchor.y) < 0.2) continue;
        const dToCursor = Math.hypot(proj.point.x - workingPt.x, proj.point.y - workingPt.y);
        if (dToCursor <= bestPerpDist) {
          bestPerpDist = dToCursor;
          bestPerp = { pt: proj.point, angleDeg: proj.angleDeg };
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
        };
      }
    }

    // 5. NEAREST ON WALL / ON LOT SNAP (immediate continuous snap anywhere along existing walls)
    let bestNear: { pt: Point2D; source: 'wall' | 'lot'; angleDeg: number } | null = null;
    let bestNearDist = aperture * 1.15;
    for (const seg of segments) {
      const proj = projectPointOntoSegment(workingPt, seg);
      if (proj.dist <= bestNearDist) {
        bestNearDist = proj.dist;
        bestNear = { pt: proj.point, source: seg.source, angleDeg: proj.angleDeg };
      }
    }
    if (bestNear) {
      return {
        point: bestNear.pt,
        kind: bestNear.source === 'wall' ? 'nearest-wall' : 'nearest-lot',
        label: bestNear.source === 'wall' ? 'On Wall' : 'On Lot',
        guides: [],
        edgeAngleDeg: bestNear.angleDeg,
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

    // 7. ORTHOGONAL ALIGNMENT TRACKING (AutoCAD OTRACK horizontal/vertical extension guides)
    const trackThreshold = aperture * 0.72;
    let alignXRef: Point2D | null = null;
    let bestDx = trackThreshold;
    let alignYRef: Point2D | null = null;
    let bestDy = trackThreshold;

    const trackingCandidates = anchor ? [...endpoints, anchor] : endpoints;
    for (const ref of trackingCandidates) {
      // Skip if right on top of the active anchor
      if (anchor && Math.hypot(ref.x - anchor.x, ref.y - anchor.y) < 1e-4) {
        // Still allow orthogonal tracking from the active anchor!
      }
      const dx = Math.abs(workingPt.x - ref.x);
      const dy = Math.abs(workingPt.y - ref.y);
      // Only align X when separated along Y, and align Y when separated along X
      if (dx <= bestDx && dy > 0.15) {
        bestDx = dx;
        alignXRef = ref;
      }
      if (dy <= bestDy && dx > 0.15) {
        bestDy = dy;
        alignYRef = ref;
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
      if (alignXRef) {
        guides.push({ x1: alignXRef.x, y1: alignXRef.y, x2: pt.x, y2: pt.y });
      }
      if (alignYRef) {
        guides.push({ x1: alignYRef.x, y1: alignYRef.y, x2: pt.x, y2: pt.y });
      }
      return {
        point: pt,
        kind: 'alignment',
        label: alignXRef && alignYRef ? 'Align X/Y' : alignXRef ? 'Align X' : 'Align Y',
        guides,
      };
    }
  }

  // 7. GRID FALLBACK (0.5 m grid cells)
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
  const rad = (deltaDeg * Math.PI) / 180;

  return allItems.map((item) => {
    if (!idSet.has(item.id)) return item;
    if (item.type === 'wall') {
      const p1 = rotatePointAround({ x: item.x1, y: item.y1 }, center, rad);
      const p2 = rotatePointAround({ x: item.x2, y: item.y2 }, center, rad);
      return { ...item, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    if (item.type === 'lot-boundary') {
      return {
        ...item,
        points: item.points.map((pt) => rotatePointAround(pt, center, rad)),
      };
    }
    const nextPos = rotatePointAround({ x: item.x, y: item.y }, center, rad);
    return {
      ...item,
      x: nextPos.x,
      y: nextPos.y,
      rotation: normalizeAngle(item.rotation + deltaDeg),
    };
  });
}
