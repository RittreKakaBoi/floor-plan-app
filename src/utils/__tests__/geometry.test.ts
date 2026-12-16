import { describe, expect, it } from 'vitest';
import type { FloorPlanItem, LotBoundaryItem, WallItem } from '../../types/floorplan';
import {
  computePlanBounds,
  computePolygonArea,
  computePolygonCentroid,
  computePolygonPerimeter,
  constrainWallAngle,
  findNearestWallEndpoint,
  getHostWallEndDimensions,
  getItemPrimaryAngleDeg,
  getItemsInMarquee,
  getRotationSnapArray,
  getWallAngleDeg,
  getWallLength,
  resolveDraftEndpoint,
  resolveSmartMoveSnap,
  resolveSmartSnap,
  rotateFloorPlanItemsAroundCenter,
  rotateFloorPlanItemsAroundPoint,
  rotatePolygon,
  snapAngleToStep,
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

  it('resolves drafted endpoints from manual length and angle overrides', () => {
    const start = { x: 1, y: 2 };
    const pointer = { x: 4, y: 2 }; // 3m at 0 deg

    // Unlocked returns pointer unchanged
    expect(resolveDraftEndpoint(start, pointer, null, null)).toEqual(pointer);

    // Length-only override keeps pointer angle (0 deg)
    expect(resolveDraftEndpoint(start, pointer, 5.5, null)).toEqual({ x: 6.5, y: 2 });

    // Angle-only override keeps pointer distance (3m) at 90 deg
    expect(resolveDraftEndpoint(start, pointer, null, 90)).toEqual({ x: 1, y: 5 });

    // Both length and angle locked
    const combined = resolveDraftEndpoint(start, pointer, 10, 36.87);
    expect(combined.x).toBeCloseTo(9, 1);
    expect(combined.y).toBeCloseTo(8, 1);
  });

  it('snaps with AutoCAD OSNAP priority: endpoint, intersection, midpoint, perpendicular, on-wall, and alignment', () => {
    const walls: WallItem[] = [
      { id: 'w_horiz', type: 'wall', x1: 0, y1: 0, x2: 10, y2: 0, thickness: 0.2 },
      { id: 'w_vert', type: 'wall', x1: 3, y1: -2, x2: 3, y2: 4, thickness: 0.2 },
      { id: 'w_south', type: 'wall', x1: 0, y1: 6, x2: 10, y2: 6, thickness: 0.2 },
    ];

    // 1. Endpoint
    const ep = resolveSmartSnap({ x: 0.1, y: 0.08 }, { walls, gridSnap: true, objectSnap: true });
    expect(ep.kind).toBe('endpoint');
    expect(ep.point).toEqual({ x: 0, y: 0 });

    // 2. Intersection of w_horiz and w_vert at (3, 0)
    const inter = resolveSmartSnap(
      { x: 3.12, y: 0.09 },
      { walls, gridSnap: true, objectSnap: true }
    );
    expect(inter.kind).toBe('intersection');
    expect(inter.point).toEqual({ x: 3, y: 0 });

    // 3. Midpoint of w_horiz at (5, 0)
    const mid = resolveSmartSnap({ x: 5.08, y: 0.1 }, { walls, gridSnap: true, objectSnap: true });
    expect(mid.kind).toBe('midpoint');
    expect(mid.point).toEqual({ x: 5, y: 0 });

    // 4. Perpendicular drop from anchor (7.3, 0) onto w_south at (7.3, 6)
    const perp = resolveSmartSnap(
      { x: 7.42, y: 5.9 },
      { walls, anchor: { x: 7.3, y: 0 }, gridSnap: true, objectSnap: true }
    );
    expect(perp.kind).toBe('perpendicular');
    expect(perp.point).toEqual({ x: 7.3, y: 6 });
    expect(perp.guides).toHaveLength(1);

    // 5. Continuous On-Wall snap anywhere along w_horiz (off the 0.5m grid!)
    const onWall = resolveSmartSnap(
      { x: 7.23, y: 0.12 },
      { walls, gridSnap: true, objectSnap: true }
    );
    expect(onWall.kind).toBe('nearest-wall');
    expect(onWall.point.x).toBeCloseTo(7.23, 2);
    expect(onWall.point.y).toBe(0);

    // 6. Orthogonal alignment tracking from w_vert endpoint (3, 4)
    const align = resolveSmartSnap(
      { x: 3.09, y: 8.2 },
      { walls, gridSnap: true, objectSnap: true }
    );
    expect(align.kind).toBe('alignment');
    expect(align.point.x).toBe(3);
    expect(align.guides.length).toBeGreaterThanOrEqual(1);

    // 7. When OSNAP is disabled, falls back to 0.5m grid
    const gridOnly = resolveSmartSnap(
      { x: 7.23, y: 0.12 },
      { walls, gridSnap: true, objectSnap: false }
    );
    expect(gridOnly.kind).toBe('grid');
    expect(gridOnly.point).toEqual({ x: 7, y: 0 });
  });

  it('locks dragged endpoints collinearly along extensionAxis and intersects crossing walls', () => {
    const walls: WallItem[] = [
      { id: 'w_target', type: 'wall', x1: 8, y1: -2, x2: 8, y2: 10, thickness: 0.2 },
    ];
    // Extending a 45° diagonal line from (0, 0)
    const axis = { origin: { x: 0, y: 0 }, angleRad: Math.PI / 4 };

    // Drag slightly off-axis near (4.1, 3.95) -> locks collinearly at 45°
    const ext = resolveSmartSnap(
      { x: 4.1, y: 3.95 },
      { walls, anchor: { x: 0, y: 0 }, extensionAxis: axis, gridSnap: true, objectSnap: true }
    );
    expect(ext.kind).toBe('extension');
    expect(ext.point.x).toBeCloseTo(ext.point.y, 2);

    // Drag along 45° ray until near vertical wall x=8 -> snaps to exact ray intersection (8, 8)
    const rayHit = resolveSmartSnap(
      { x: 7.92, y: 8.08 },
      { walls, anchor: { x: 0, y: 0 }, extensionAxis: axis, gridSnap: true, objectSnap: true }
    );
    expect(rayHit.kind).toBe('intersection');
    expect(rayHit.point).toEqual({ x: 8, y: 8 });
  });

  it('selects objects touched by marquee rectangle without grabbing surrounding lot interior', () => {
    const items: FloorPlanItem[] = [
      {
        id: 'lot_outer',
        type: 'lot-boundary',
        points: [
          { x: -2, y: -2 },
          { x: 12, y: -2 },
          { x: 12, y: 10 },
          { x: -2, y: 10 },
        ],
        label: 'Lot',
        showEdgeLengths: true,
        showArea: true,
      },
      { id: 'w1', type: 'wall', x1: 0, y1: 0, x2: 6, y2: 0, thickness: 0.15 },
      {
        id: 'sofa_1',
        type: 'furniture',
        kind: 'sofa',
        x: 2.5,
        y: 2,
        width: 2.2,
        height: 0.95,
        rotation: 0,
        label: 'Sofa',
      },
      {
        id: 'bed_1',
        type: 'furniture',
        kind: 'bed',
        x: 8,
        y: 6,
        width: 1.6,
        height: 2,
        rotation: 0,
        label: 'Bed',
      },
    ];

    // Marquee inside the lot enclosing sofa and crossing w1 — should NOT grab lot_outer or bed_1
    const hits = getItemsInMarquee(items, { minX: 1, minY: -0.5, maxX: 4, maxY: 3 });
    expect(hits).toEqual(['w1', 'sofa_1']);

    // Marquee touching the outer lot edge SHOULD include lot_outer
    const edgeHits = getItemsInMarquee(items, { minX: -3, minY: 2, maxX: -1, maxY: 4 });
    expect(edgeHits).toEqual(['lot_outer']);

    // Rigid group rotation rotates both items 90° around their shared center
    const rotated = rotateFloorPlanItemsAroundCenter(items, ['sofa_1', 'bed_1'], 90);
    const sofaRot = rotated.find((i) => i.id === 'sofa_1');
    const bedRot = rotated.find((i) => i.id === 'bed_1');
    expect(sofaRot?.type === 'furniture' && sofaRot.rotation).toBe(90);
    expect(bedRot?.type === 'furniture' && bedRot.rotation).toBe(90);
  });

  it('computes live measurement guides from previous wall ends when hovering, drawing along, or extending', () => {
    const walls: WallItem[] = [
      { id: 'w1', type: 'wall', x1: 0, y1: 0, x2: 6, y2: 0, thickness: 0.15 },
      { id: 'w_diag', type: 'wall', x1: 0, y1: 10, x2: 4, y2: 13, thickness: 0.15 }, // 5m at 36.87 deg
    ];

    // 1. Hovering along w1 at x=1.5 -> shows 1.50 m (primary) from left end and 4.50 m (secondary) from right end
    const hoverAlong = resolveSmartSnap(
      { x: 1.5, y: 0.08 },
      { walls, gridSnap: true, objectSnap: true }
    );
    expect(hoverAlong.kind).toBe('nearest-wall');
    expect(hoverAlong.referenceDimensions).toHaveLength(2);
    expect(hoverAlong.referenceDimensions?.[0]).toMatchObject({
      lengthMeters: 1.5,
      emphasis: 'primary',
      style: 'along-wall',
    });
    expect(hoverAlong.referenceDimensions?.[1]).toMatchObject({
      lengthMeters: 4.5,
      emphasis: 'secondary',
      style: 'along-wall',
    });

    // 2. Drawing along w1 starting at anchor (0,0) toward (4,0) -> skips duplicate (0,0)->(4,0), shows 2.00 m to far end (6,0)
    const alongFromEnd = resolveSmartSnap(
      { x: 4, y: 0.05 },
      { walls, anchor: { x: 0, y: 0 }, gridSnap: true, objectSnap: true }
    );
    expect(alongFromEnd.kind).toBe('nearest-wall');
    expect(alongFromEnd.referenceDimensions).toHaveLength(1);
    expect(alongFromEnd.referenceDimensions?.[0]).toMatchObject({
      lengthMeters: 2,
      emphasis: 'primary',
    });

    // 3. Hovering past the end of w1 along y=0 at x=8.5 -> alignment guide measures 2.50 m from (6,0)
    const pastEnd = resolveSmartSnap(
      { x: 8.5, y: 0.06 },
      { walls, gridSnap: true, objectSnap: true }
    );
    expect(pastEnd.kind).toBe('alignment');
    expect(pastEnd.referenceDimensions).toHaveLength(1);
    expect(pastEnd.referenceDimensions?.[0]).toMatchObject({
      lengthMeters: 2.5,
      style: 'extension',
    });

    // 4. Extending past diagonal wall w_diag (4,13) along its 3-4-5 axis by 2.5m -> (6, 14.5)
    const diagExt = resolveSmartSnap(
      { x: 6.02, y: 14.48 },
      { walls, gridSnap: true, objectSnap: true }
    );
    expect(diagExt.kind).toBe('extension');
    expect(diagExt.referenceDimensions).toHaveLength(1);
    expect(diagExt.referenceDimensions?.[0].lengthMeters).toBeCloseTo(2.5, 1);

    // 5. Host wall end dimensions for a wall draft starting mid-wall at (2, 0)
    const startDims = getHostWallEndDimensions({ x: 2, y: 0 }, walls);
    expect(startDims).toHaveLength(2);
    expect(startDims[0].lengthMeters).toBe(2);
    expect(startDims[1].lengthMeters).toBe(4);
    expect(getHostWallEndDimensions({ x: 0, y: 0 }, walls)).toEqual([]);
  });

  it('snaps rotation angles to configurable quick-snap increments and rotates by specific angles', () => {
    expect(snapAngleToStep(37.4, 15)).toBe(30);
    expect(snapAngleToStep(38.1, 15)).toBe(45);
    expect(snapAngleToStep(355, 15)).toBe(0);
    expect(snapAngleToStep(62, 45)).toBe(45);
    expect(snapAngleToStep(68, 45)).toBe(90);
    expect(snapAngleToStep(37.4, 0)).toBe(37.4);

    expect(getRotationSnapArray(90)).toEqual([0, 90, 180, 270]);
    expect(getRotationSnapArray(45)).toHaveLength(8);
    expect(getRotationSnapArray(15)).toHaveLength(24);
    expect(getRotationSnapArray(0)).toEqual([]);

    const table: FloorPlanItem = {
      id: 't1',
      type: 'furniture',
      kind: 'table',
      x: 4,
      y: 3,
      width: 1.6,
      height: 1.0,
      rotation: 0,
      label: 'Dining Table',
    };
    const rotated = rotateFloorPlanItemsAroundCenter([table], ['t1'], 37.5);
    expect(getItemPrimaryAngleDeg(rotated[0])).toBe(37.5);
    expect(snapAngleToStep(getItemPrimaryAngleDeg(rotated[0])!, 15)).toBe(45);
  });

  it('rotates single objects and multi-selected groups rigidly around a chosen base point', () => {
    const items: FloorPlanItem[] = [
      { id: 'w1', type: 'wall', x1: 2, y1: 2, x2: 6, y2: 2, thickness: 0.15 },
      {
        id: 'c1',
        type: 'furniture',
        kind: 'counter',
        x: 4,
        y: 2,
        width: 1.8,
        height: 0.65,
        rotation: 0,
        label: 'Counter',
      },
    ];

    // Rotate both wall and counter +90° around base point (2, 2) (wall's start endpoint)
    const rotated = rotateFloorPlanItemsAroundPoint(items, ['w1', 'c1'], 90, { x: 2, y: 2 });
    const w = rotated[0] as WallItem;
    const c = rotated[1];

    // Wall start stays anchored at (2, 2), wall end swings from (6, 2) -> (2, 6)
    expect(w.x1).toBeCloseTo(2, 3);
    expect(w.y1).toBeCloseTo(2, 3);
    expect(w.x2).toBeCloseTo(2, 3);
    expect(w.y2).toBeCloseTo(6, 3);

    // Counter center orbits from (4, 2) -> (2, 4) and its own orientation becomes 90°
    expect(c.type === 'furniture' && c.x).toBeCloseTo(2, 3);
    expect(c.type === 'furniture' && c.y).toBeCloseTo(4, 3);
    expect(c.type === 'furniture' && c.rotation).toBe(90);
  });

  it('snaps moving furniture flush to walls, edge-to-edge to adjacent furniture, and snaps walls/groups to endpoints', () => {
    const items: FloorPlanItem[] = [
      { id: 'w-top', type: 'wall', x1: 0, y1: 0, x2: 6, y2: 0, thickness: 0.2 },
      { id: 'w-left', type: 'wall', x1: 0, y1: 0, x2: 0, y2: 4, thickness: 0.2 },
      { id: 'w-move', type: 'wall', x1: 2, y1: 3, x2: 4, y2: 3, thickness: 0.15 },
      {
        id: 'counter',
        type: 'furniture',
        kind: 'counter',
        x: 2,
        y: 1.5,
        width: 1.8,
        height: 0.65,
        rotation: 0,
        label: 'Counter',
      },
      {
        id: 'sink',
        type: 'furniture',
        kind: 'sink',
        x: 4.5,
        y: 1.5,
        width: 0.9,
        height: 0.65,
        rotation: 0,
        label: 'Sink',
      },
    ];

    // 1. Move counter upward toward horizontal wall at y=0 (thickness=0.2 => inner face at y=0.10).
    // Counter height=0.65 => halfH=0.325 => flush center y = 0.425 (rawDy = -1.03 => y=0.47, within tol)
    const flushRes = resolveSmartMoveSnap(items, ['counter'], { dx: 0.04, dy: -1.03 }, {
      gridSnap: true,
      objectSnap: true,
      gridStep: 0.25,
    });
    expect(1.5 + flushRes.dy).toBeCloseTo(0.425, 3);
    expect(flushRes.snap?.label).toBe('Flush Wall');

    // 2. Move sink leftward next to stationary counter (counter right edge = 2 + 0.9 = 2.9;
    // sink width = 0.9 => halfW = 0.45 => edge-to-edge center x = 3.35).
    // Drag rawDx = -1.10 (center x = 3.40, 0.05m from 3.35) and rawDy = 0.03 (aligns Y back to 1.50).
    const edgeRes = resolveSmartMoveSnap(items, ['sink'], { dx: -1.1, dy: 0.03 }, {
      gridSnap: true,
      objectSnap: true,
      gridStep: 0.25,
    });
    expect(4.5 + edgeRes.dx).toBeCloseTo(3.35, 3);
    expect(1.5 + edgeRes.dy).toBeCloseTo(1.5, 3);
    expect(edgeRes.snap).not.toBeNull();

    // 3. Move wall body near stationary wall endpoint (0, 4) -> snaps start endpoint (2, 3) to (0, 4)
    const wallRes = resolveSmartMoveSnap(items, ['w-move'], { dx: -1.94, dy: 1.05 }, {
      gridSnap: true,
      objectSnap: true,
      gridStep: 0.5,
    });
    expect(wallRes.dx).toBeCloseTo(-2, 3);
    expect(wallRes.dy).toBeCloseTo(1, 3);
    expect(wallRes.snap?.kind).toBe('endpoint');

    // 4. Move multi-selected group (w-move + counter) toward stationary endpoint (0, 4)
    const groupRes = resolveSmartMoveSnap(items, ['w-move', 'counter'], { dx: -1.96, dy: 0.97 }, {
      gridSnap: true,
      objectSnap: true,
      gridStep: 0.5,
    });
    expect(groupRes.dx).toBeCloseTo(-2, 3);
    expect(groupRes.dy).toBeCloseTo(1, 3);
    expect(groupRes.snap?.kind).toBe('endpoint');

    // 5. Alt key (disableAll) bypasses all snapping cleanly
    const rawRes = resolveSmartMoveSnap(items, ['counter'], { dx: 0.137, dy: -1.031 }, {
      gridSnap: true,
      objectSnap: true,
      disableAll: true,
      gridStep: 0.25,
    });
    expect(rawRes.dx).toBeCloseTo(0.137, 3);
    expect(rawRes.dy).toBeCloseTo(-1.031, 3);
    expect(rawRes.snap).toBeNull();
  });
});
