import type { Point2D } from '../types/floorplan';
import { computePolygonArea, computePolygonPerimeter, roundToPrecision } from './geometry';

export type NS = 'N' | 'S';
export type EW = 'E' | 'W';

export interface BearingCourse {
  id: string;
  ns: NS;
  deg: number; // 0..90
  min: number; // 0..59
  sec: number; // 0..59
  ew: EW;
  distance: number; // meters (> 0)
}

export interface TraverseResult {
  /** Closed polygon vertices (length === courses.length) in canvas meters (North = -Y, East = +X) */
  points: Point2D[];
  /** Raw unadjusted endpoint after walking all courses from (0, 0) */
  rawEndPoint: Point2D;
  /** Distance (meters) between rawEndPoint and start point (0, 0) */
  closureErrorMeters: number;
  /** Linear precision ratio (perimeter / closureError), or Infinity if exact */
  precisionRatio: number;
  areaSqM: number;
  perimeterMeters: number;
}

/**
 * Converts a Philippine quadrant bearing + distance into canvas delta (dx, dy) in meters.
 * Plan convention: North = -Y (up), South = +Y (down), East = +X (right), West = -X (left).
 */
export function bearingToDelta(course: Pick<BearingCourse, 'ns' | 'deg' | 'min' | 'sec' | 'ew' | 'distance'>): Point2D {
  const totalDeg = course.deg + course.min / 60 + course.sec / 3600;
  const rad = (totalDeg * Math.PI) / 180;
  const sinVal = Math.sin(rad);
  const cosVal = Math.cos(rad);
  const signX = course.ew === 'E' ? 1 : -1;
  const signY = course.ns === 'S' ? 1 : -1;

  return {
    x: signX * course.distance * sinVal,
    y: signY * course.distance * cosVal,
  };
}

/**
 * Formats a canvas edge p1 -> p2 as a standard Philippine surveyor quadrant bearing
 * (e.g. "S 89° 54' W" or "DUE NORTH").
 */
export function formatQuadrantBearing(p1: Point2D, p2: Point2D): string {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y; // +Y = South, -Y = North
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return '—';

  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  if (absX < 1e-4) {
    return dy < 0 ? 'DUE NORTH' : 'DUE SOUTH';
  }
  if (absY < 1e-4) {
    return dx > 0 ? 'DUE EAST' : 'DUE WEST';
  }

  const ns: NS = dy <= 0 ? 'N' : 'S';
  const ew: EW = dx >= 0 ? 'E' : 'W';
  const angleFromMeridianDeg = (Math.atan2(absX, absY) * 180) / Math.PI;
  const totalMinutes = Math.round(angleFromMeridianDeg * 60);
  const deg = Math.floor(totalMinutes / 60);
  const min = totalMinutes % 60;

  if (deg === 0 && min === 0) {
    return ns === 'N' ? 'DUE NORTH' : 'DUE SOUTH';
  }
  if (deg === 90 && min === 0) {
    return ew === 'E' ? 'DUE EAST' : 'DUE WEST';
  }

  return `${ns} ${deg}° ${String(min).padStart(2, '0')}' ${ew}`;
}

/**
 * Converts an existing lot polygon's edges back into editable BearingCourse rows.
 */
export function polygonToBearingCourses(points: Point2D[]): BearingCourse[] {
  if (points.length < 3) return [];
  return points.map((p1, idx) => {
    const p2 = points[(idx + 1) % points.length];
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = roundToPrecision(Math.hypot(dx, dy), 2);
    const ns: NS = dy <= 0 ? 'N' : 'S';
    const ew: EW = dx >= 0 ? 'E' : 'W';
    const angleDeg = (Math.atan2(Math.abs(dx), Math.abs(dy)) * 180) / Math.PI;
    const totalSec = Math.round(angleDeg * 3600);
    const deg = Math.floor(totalSec / 3600);
    const remSec = totalSec % 3600;
    const min = Math.floor(remSec / 60);
    const sec = remSec % 60;

    return {
      id: `course_${idx + 1}`,
      ns,
      deg,
      min,
      sec,
      ew,
      distance: Math.max(0.01, dist),
    };
  });
}

/**
 * Walks an ordered list of Philippine bearing courses starting at `origin` and returns
 * the resulting lot polygon, closure error, area, and perimeter.
 * When `applyBowditch` is true and courses.length >= 3, distributes closure error
 * proportionally to each course's length (Compass Rule) so the lot closes tightly to P1.
 */
export function computeTraverse(
  courses: BearingCourse[],
  options?: { applyBowditch?: boolean; origin?: Point2D }
): TraverseResult {
  const applyBowditch = options?.applyBowditch ?? true;
  const origin = options?.origin ?? { x: 0, y: 0 };

  if (courses.length === 0) {
    return {
      points: [],
      rawEndPoint: origin,
      closureErrorMeters: 0,
      precisionRatio: Infinity,
      areaSqM: 0,
      perimeterMeters: 0,
    };
  }

  const deltas = courses.map((c) => bearingToDelta(c));
  const totalDist = courses.reduce((sum, c) => sum + Math.max(0, c.distance), 0);

  let curX = origin.x;
  let curY = origin.y;
  const rawVertices: Point2D[] = [{ x: curX, y: curY }];

  for (let i = 0; i < deltas.length; i++) {
    curX += deltas[i].x;
    curY += deltas[i].y;
    if (i < deltas.length - 1) {
      rawVertices.push({ x: curX, y: curY });
    }
  }

  const rawEndPoint: Point2D = {
    x: roundToPrecision(curX, 3),
    y: roundToPrecision(curY, 3),
  };

  const errX = curX - origin.x;
  const errY = curY - origin.y;
  const closureErrorMeters = roundToPrecision(Math.hypot(errX, errY), 3);
  const precisionRatio =
    closureErrorMeters > 1e-4 ? Math.round(totalDist / closureErrorMeters) : Infinity;

  let finalPoints: Point2D[];
  if (applyBowditch && courses.length >= 3 && totalDist > 1e-4 && closureErrorMeters > 1e-4) {
    let accDist = 0;
    let adjX = origin.x;
    let adjY = origin.y;
    finalPoints = [{ x: roundToPrecision(origin.x, 3), y: roundToPrecision(origin.y, 3) }];

    for (let i = 0; i < courses.length - 1; i++) {
      accDist += Math.max(0, courses[i].distance);
      const frac = accDist / totalDist;
      adjX = rawVertices[i + 1].x - errX * frac;
      adjY = rawVertices[i + 1].y - errY * frac;
      finalPoints.push({
        x: roundToPrecision(adjX, 3),
        y: roundToPrecision(adjY, 3),
      });
    }
  } else {
    finalPoints = rawVertices.map((pt) => ({
      x: roundToPrecision(pt.x, 3),
      y: roundToPrecision(pt.y, 3),
    }));
  }

  // Shift points so bounding-box top-left starts cleanly near origin (0, 0) for neat canvas placement
  let minX = Infinity;
  let minY = Infinity;
  for (const pt of finalPoints) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
  }
  const normalizedPoints = finalPoints.map((pt) => ({
    x: roundToPrecision(pt.x - minX + origin.x, 3),
    y: roundToPrecision(pt.y - minY + origin.y, 3),
  }));

  return {
    points: normalizedPoints,
    rawEndPoint,
    closureErrorMeters,
    precisionRatio,
    areaSqM: computePolygonArea(normalizedPoints),
    perimeterMeters: computePolygonPerimeter(normalizedPoints),
  };
}

/**
 * Parses pasted Philippine TCT / OCT Technical Description text into BearingCourse rows.
 * Handles formats such as:
 * - "1-2  S. 89 deg. 54' W., 49.48 m"
 * - "4-5  N. 60 deg 54' E., 38.46 m."
 * - "N 45° 12' 30\" E, 25.00 m"
 * - "S 12-30 W 18.50"
 * - "3-4 DUE NORTH, 15.00 m"
 * Automatically ignores tie-line sentences mentioning "BLLM", "BBM", "MBM", or "Beginning at".
 */
export function parsePhilippineTechnicalDescription(text: string): BearingCourse[] {
  const lines = text
    .split(/\r?\n|;/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const courses: BearingCourse[] = [];

  // Full quadrant pattern: optional line label (e.g. "1-2" or "1 to 2"), N/S, deg, optional min, optional sec, E/W, distance
  const quadrantRegex =
    /(?:^|\s)(?:(?:line\s*)?\d+\s*(?:-|to|–|—)\s*\d+\s*[:.,]?\s*)?([NS])\.?\s*,?\s*(\d{1,2})\s*(?:deg\.?|°|d|-)\s*(?:(\d{1,2})\s*(?:'|’|′|min\.?|m|-)?\s*)?(?:(\d{1,2}(?:\.\d+)?)\s*(?:"|”|″|sec\.?|s)?\s*)?([EW])\.?\s*[,;:\s]+\s*(\d+(?:\.\d+)?)\s*(?:m\.?|meters?|mts\.?)?/i;

  // Cardinal DUE direction pattern: e.g. "DUE NORTH, 20.00 m" or "3-4 DUE EAST 15 m"
  const dueRegex =
    /(?:^|\s)(?:(?:line\s*)?\d+\s*(?:-|to|–|—)\s*\d+\s*[:.,]?\s*)?DUE\s+(NORTH|SOUTH|EAST|WEST)\s*[,;:\s]+\s*(\d+(?:\.\d+)?)\s*(?:m\.?|meters?|mts\.?)?/i;

  for (const rawLine of lines) {
    // Skip tie-line headers (e.g. "Beginning at a point marked '1' ... from BLLM No. 1 ...")
    if (/\b(bllm|bbm|mbm|blbm|beginning\s+at|tie\s+line|area\s*:)\b/i.test(rawLine)) {
      continue;
    }

    const dueMatch = rawLine.match(dueRegex);
    if (dueMatch) {
      const dir = dueMatch[1].toUpperCase();
      const distance = parseFloat(dueMatch[2]);
      if (Number.isFinite(distance) && distance > 0) {
        const ns: NS = dir === 'SOUTH' ? 'S' : 'N';
        const ew: EW = dir === 'WEST' ? 'W' : 'E';
        const deg = dir === 'EAST' || dir === 'WEST' ? 90 : 0;
        courses.push({
          id: `course_${courses.length + 1}`,
          ns,
          deg,
          min: 0,
          sec: 0,
          ew,
          distance,
        });
      }
      continue;
    }

    const qMatch = rawLine.match(quadrantRegex);
    if (qMatch) {
      const ns = qMatch[1].toUpperCase() as NS;
      const deg = Math.min(90, Math.max(0, parseInt(qMatch[2], 10)));
      const min = qMatch[3] ? Math.min(59, Math.max(0, parseInt(qMatch[3], 10))) : 0;
      const sec = qMatch[4] ? Math.min(59, Math.max(0, Math.round(parseFloat(qMatch[4])))) : 0;
      const ew = qMatch[5].toUpperCase() as EW;
      const distance = parseFloat(qMatch[6]);

      if (Number.isFinite(distance) && distance > 0) {
        courses.push({
          id: `course_${courses.length + 1}`,
          ns,
          deg,
          min,
          sec,
          ew,
          distance,
        });
      }
    }
  }

  return courses;
}

export const SAMPLE_PH_TCT_TEXT = `1-2   S. 89 deg. 54' W.,   49.48 m
2-3   S. 83 deg. 14' W.,   81.59 m
3-4   N. 29 deg.  6' W.,   51.12 m
4-5   N. 60 deg  54' E.,   38.46 m
5-6   S. 27 deg.  1' E.,   12.42 m
6-7   N. 62 deg. 43' E.,   23.10 m
7-8   N. 65 deg. 16' E.,   77.65 m
8-1   S. 16 deg. 18' E.,   89.27 m`;
