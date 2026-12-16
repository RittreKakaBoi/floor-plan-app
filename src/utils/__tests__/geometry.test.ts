import { describe, expect, it } from 'vitest';
import type { LotBoundaryItem, WallItem } from '../../types/floorplan';
import {
  computePlanBounds,
  computePolygonArea,
  computePolygonCentroid,
  computePolygonPerimeter,
  constrainWallAngle,
  findNearestWallEndpoint,
  getWallAngleDeg,
  getWallLength,
  rotatePolygon,
  snapPointToGrid,
  snapPointToNearestWall,
  snapValue,
  updatePolygonEdgeLength,
  updateWallByLengthAndAngle,
} from '../geometry';

describe('geometry utilities', () => {
  it('snaps values and points to 0.5m grid cells', () => {
    expect(snapValue(1.24)).toBe(1);
    expect(snapValue(1.26)).toBe(1.5);
    expect(snapPointToGrid({ x: 2.32, y: -0.74 }, true)).toEqual({ x: 2.5, y: -0.5 });
    expect(snapPointToGrid({ x: 2.32, y: -0.74 }, false)).toEqual({ x: 2.32, y: -0.74 });
  });

  it('computes wall length, angle, and endpoint updates accurately', () => {
    const wall: WallItem = {
      id: 'w1',
      type: 'wall',
      x1: 0,
      y1: 0,
      x2: 3,
      y2: 4,
      thickness: 0.15,
    };
    expect(getWallLength(wall)).toBe(5);
    expect(getWallAngleDeg(wall)).toBeCloseTo(53.1, 1);

    const rotated = updateWallByLengthAndAngle(wall, 6, 90);
    expect(rotated.x2).toBeCloseTo(0, 3);
    expect(rotated.y2).toBeCloseTo(6, 3);
  });

  it('constrains wall drafting angles to 45° increments', () => {
    const constrained = constrainWallAngle({ x: 0, y: 0 }, { x: 4, y: 0.3 });
    expect(constrained.y).toBeCloseTo(0, 3);
    expect(constrained.x).toBeGreaterThan(3.9);
  });

  it('finds nearest wall endpoint within magnetic threshold', () => {
    const walls: WallItem[] = [
      { id: 'w1', type: 'wall', x1: 0, y1: 0, x2: 5, y2: 0, thickness: 0.15 },
    ];
    expect(findNearestWallEndpoint({ x: 5.12, y: 0.1 }, walls, 0.25)).toEqual({ x: 5, y: 0 });
    expect(findNearestWallEndpoint({ x: 2.5, y: 1.5 }, walls, 0.25)).toBeNull();
  });

  it('projects door/window placements onto nearby walls with aligned rotation', () => {
    const walls: WallItem[] = [
      { id: 'w_vert', type: 'wall', x1: 4, y1: 0, x2: 4, y2: 6, thickness: 0.2 },
    ];
    const snapped = snapPointToNearestWall({ x: 4.18, y: 2.53 }, walls, 0.45, true);
    expect(snapped).not.toBeNull();
    expect(snapped?.x).toBe(4);
    expect(snapped?.y).toBe(2.5);
    expect(snapped?.rotation).toBe(90);
    expect(snapped?.wallId).toBe('w_vert');
  });

  it('computes padded bounding box for items including lot boundaries', () => {
    const lot: LotBoundaryItem = {
      id: 'lot_1',
      type: 'lot-boundary',
      points: [
        { x: -2, y: -2 },
        { x: 10, y: -2 },
        { x: 10, y: 8 },
        { x: -2, y: 8 },
      ],
      label: 'Lot 1',
      showEdgeLengths: true,
      showArea: true,
    };
    const bounds = computePlanBounds([lot], 1.0);
    expect(bounds).not.toBeNull();
    expect(bounds!.minX).toBeCloseTo(-3.35, 2);
    expect(bounds!.maxX).toBeCloseTo(11.35, 2);
  });

  it('computes lot polygon area, perimeter, centroid, rotation, and edge resize', () => {
    const rect = [
      { x: 0, y: 0 },
      { x: 12, y: 0 },
      { x: 12, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(computePolygonArea(rect)).toBe(120);
    expect(computePolygonPerimeter(rect)).toBe(44);
    expect(computePolygonCentroid(rect)).toEqual({ x: 6, y: 5 });

    const rotated = rotatePolygon(rect, 90);
    expect(computePolygonArea(rotated)).toBeCloseTo(120, 1);

    const resized = updatePolygonEdgeLength(rect, 0, 15);
    expect(resized[1]).toEqual({ x: 15, y: 0 });
  });
});
