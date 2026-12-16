import type Konva from 'konva';
import React from 'react';
import { Circle, Group, Line, Rect, Text } from 'react-konva';
import type { LotBoundaryItem, Point2D } from '../../types/floorplan';
import { formatQuadrantBearing } from '../../utils/bearings';
import {
  computePolygonArea,
  computePolygonCentroid,
  formatArea,
  formatMeters,
  metersToPx,
  pxToMeters,
  roundToPrecision,
  snapPointToGrid,
  translatePolygon,
} from '../../utils/geometry';

interface LotBoundaryShapeProps {
  lot: LotBoundaryItem;
  isSelected: boolean;
  isMultiSelected: boolean;
  isSelectMode: boolean;
  snapToGrid: boolean;
  scale: number;
  onSelect: (additive: boolean) => void;
  onDragStartSnapshot: () => void;
  onUpdateLive: (updater: (item: LotBoundaryItem) => LotBoundaryItem) => void;
  onUpdateCommit: (updater: (item: LotBoundaryItem) => LotBoundaryItem) => void;
  onGroupDragMove?: (dxMeters: number, dyMeters: number) => void;
  onGroupDragEnd?: (dxMeters: number, dyMeters: number) => void;
  onCommitSnapshot: () => void;
  onSnapCorner?: (
    rawPt: Point2D,
    excludeLotId: string,
    anchor: Point2D | null,
    modifiers: { altKey: boolean; shiftKey: boolean }
  ) => Point2D;
  onSnapMoveDelta?: (rawDx: number, rawDy: number, altKey: boolean) => { dx: number; dy: number };
  onClearSnap?: () => void;
}

export const LotBoundaryShape: React.FC<LotBoundaryShapeProps> = React.memo(
  ({
    lot,
    isSelected,
    isMultiSelected,
    isSelectMode,
    snapToGrid,
    scale,
    onSelect,
    onDragStartSnapshot,
    onUpdateLive,
    onUpdateCommit,
    onGroupDragMove,
    onGroupDragEnd,
    onCommitSnapshot,
    onSnapCorner,
    onSnapMoveDelta,
    onClearSnap,
  }) => {
    if (lot.points.length < 3) return null;

    const flatPxPoints = lot.points.flatMap((p) => [metersToPx(p.x), metersToPx(p.y)]);
    const centroid = computePolygonCentroid(lot.points);
    const centroidPx = { x: metersToPx(centroid.x), y: metersToPx(centroid.y) };
    const areaSqM = computePolygonArea(lot.points);

    // Compute top-left bounds to position the lot tag cleanly outside the floor plan interior
    let minX = Infinity;
    let minY = Infinity;
    for (const p of lot.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
    }

    const strokeColor = isSelected ? '#1D4ED8' : '#0F766E';
    const fillColor = isSelected ? 'rgba(37, 99, 235, 0.055)' : 'rgba(15, 118, 110, 0.04)';
    const safeScale = Math.max(0.04, scale);
    const invScale = 1 / Math.max(0.04, Math.min(scale, 1.35));
    const handleRadius = 6.5 / safeScale;
    const pinRadius = 4.2 / safeScale;
    const strokeScale = Math.min(safeScale, 1.3);

    const handleBodyDragStart = () => {
      if (!isSelected) onSelect(false);
      onDragStartSnapshot();
    };

    const resolveBodyDelta = (rawDx: number, rawDy: number, altKey: boolean) => {
      if (onSnapMoveDelta) {
        return onSnapMoveDelta(rawDx, rawDy, altKey);
      }
      const useSnap = snapToGrid && !altKey;
      const anchor = lot.points[0];
      const snappedAnchor = snapPointToGrid({ x: anchor.x + rawDx, y: anchor.y + rawDy }, useSnap);
      return {
        dx: roundToPrecision(snappedAnchor.x - anchor.x, 3),
        dy: roundToPrecision(snappedAnchor.y - anchor.y, 3),
      };
    };

    const handleBodyDragMove = (e: Konva.KonvaEventObject<DragEvent>) => {
      const rawDx = pxToMeters(e.target.x());
      const rawDy = pxToMeters(e.target.y());
      const { dx, dy } = resolveBodyDelta(rawDx, rawDy, e.evt.altKey);
      e.target.position({ x: metersToPx(dx), y: metersToPx(dy) });
      if (isMultiSelected && onGroupDragMove) {
        onGroupDragMove(dx, dy);
      }
    };

    const handleBodyDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
      const rawDx = pxToMeters(e.target.x());
      const rawDy = pxToMeters(e.target.y());
      e.target.position({ x: 0, y: 0 });
      const { dx: deltaX, dy: deltaY } = resolveBodyDelta(rawDx, rawDy, e.evt.altKey);
      onClearSnap?.();

      if (isMultiSelected && onGroupDragEnd) {
        onGroupDragEnd(deltaX, deltaY);
        return;
      }

      onUpdateLive((item) => ({
        ...item,
        points: translatePolygon(item.points, deltaX, deltaY),
      }));
      onCommitSnapshot();
    };

    const handleVertexDragMove = (
      index: number,
      e: Konva.KonvaEventObject<DragEvent>
    ) => {
      e.cancelBubble = true;
      const rawPt: Point2D = {
        x: pxToMeters(e.target.x()),
        y: pxToMeters(e.target.y()),
      };
      const prevCorner = lot.points[(index - 1 + lot.points.length) % lot.points.length] ?? null;
      const snapped = onSnapCorner
        ? onSnapCorner(rawPt, lot.id, prevCorner, {
            altKey: e.evt.altKey,
            shiftKey: e.evt.shiftKey,
          })
        : snapPointToGrid(rawPt, snapToGrid && !e.evt.altKey);
      e.target.position({ x: metersToPx(snapped.x), y: metersToPx(snapped.y) });

      onUpdateLive((item) => ({
        ...item,
        points: item.points.map((pt, idx) => (idx === index ? snapped : pt)),
      }));
    };

    const handleInsertMidpoint = (edgeIndex: number) => {
      const a = lot.points[edgeIndex];
      const b = lot.points[(edgeIndex + 1) % lot.points.length];
      const mid = snapPointToGrid(
        { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        snapToGrid,
        0.25
      );
      onUpdateCommit((item) => {
        const next = [...item.points];
        next.splice(edgeIndex + 1, 0, mid);
        return { ...item, points: next };
      });
    };

    const tagText = `${(lot.label || 'LOT BOUNDARY').toUpperCase()} · ${formatArea(areaSqM)}`;
    const tagWidth = Math.max(120, tagText.length * 6.5 + 18);
    const showAnyEdgeBadge = lot.showEdgeLengths || Boolean(lot.showBearings);

    return (
      <Group name="lot-boundary-group">
        {/* Non-interactive translucent parcel fill so inner canvas remains easy to pan & draft */}
        <Line
          points={flatPxPoints}
          closed
          fill={fillColor}
          listening={false}
        />

        {/* Interactive perimeter property line & title tag */}
        <Group
          draggable={isSelectMode}
          onClick={(e) => {
            if (!isSelectMode) return;
            e.cancelBubble = true;
            onSelect(e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey);
          }}
          onTap={(e) => {
            if (!isSelectMode) return;
            e.cancelBubble = true;
            onSelect(false);
          }}
          onDragStart={handleBodyDragStart}
          onDragMove={handleBodyDragMove}
          onDragEnd={handleBodyDragEnd}
        >
          {/* Selection halo */}
          {isSelected && (
            <Line
              points={flatPxPoints}
              closed
              stroke="#2563EB"
              strokeWidth={7 / safeScale}
              opacity={0.2}
              listening={false}
            />
          )}

          {/* Architectural surveyor property line (dash-dot-dot) */}
          <Line
            points={flatPxPoints}
            closed
            fillEnabled={false}
            stroke={strokeColor}
            strokeWidth={2.2 / strokeScale}
            dash={[14 / strokeScale, 5 / strokeScale, 3 / strokeScale, 5 / strokeScale]}
            lineJoin="miter"
            hitStrokeWidth={18 / Math.min(safeScale, 1.2)}
          />

          {/* Lot Title & Area Tag positioned cleanly above top-left bound */}
          {lot.showArea && (
            <Group
              x={metersToPx(minX)}
              y={metersToPx(minY) - 28 * invScale}
              scaleX={invScale}
              scaleY={invScale}
            >
              <Rect
                x={0}
                y={0}
                width={tagWidth}
                height={20}
                fill={isSelected ? '#1D4ED8' : '#0F766E'}
                cornerRadius={4}
              />
              <Text
                x={0}
                y={4.5}
                width={tagWidth}
                align="center"
                text={tagText}
                fontSize={10}
                fontFamily="JetBrains Mono, monospace"
                fontStyle="600"
                fill="#FFFFFF"
              />
            </Group>
          )}
        </Group>

        {/* Edge length & surveyor bearing badges pushed outward from polygon centroid */}
        {showAnyEdgeBadge &&
          lot.points.map((pt, idx) => {
            const next = lot.points[(idx + 1) % lot.points.length];
            const len = Math.hypot(next.x - pt.x, next.y - pt.y);
            if (len < 0.4) return null;

            const x1 = metersToPx(pt.x);
            const y1 = metersToPx(pt.y);
            const x2 = metersToPx(next.x);
            const y2 = metersToPx(next.y);
            const midX = (x1 + x2) / 2;
            const midY = (y1 + y2) / 2;

            const angleRad = Math.atan2(y2 - y1, x2 - x1);
            let displayAngle = ((angleRad * 180) / Math.PI + 360) % 360;
            if (displayAngle > 90 && displayAngle < 270) {
              displayAngle = (displayAngle + 180) % 360;
            }

            // Pick outward normal pointing away from centroid
            let nx = -Math.sin(angleRad);
            let ny = Math.cos(angleRad);
            const toOutX = midX - centroidPx.x;
            const toOutY = midY - centroidPx.y;
            if (nx * toOutX + ny * toOutY < 0) {
              nx = -nx;
              ny = -ny;
            }

            const showBoth = lot.showEdgeLengths && Boolean(lot.showBearings);
            const bearingText = lot.showBearings ? formatQuadrantBearing(pt, next) : '';
            const lengthText = lot.showEdgeLengths ? formatMeters(len) : '';

            const offsetPx = (showBoth ? 21 : 15) * invScale;
            const labelX = midX + nx * offsetPx;
            const labelY = midY + ny * offsetPx;

            const primaryText = showBoth ? bearingText : bearingText || lengthText;
            const maxChars = showBoth
              ? Math.max(bearingText.length, lengthText.length)
              : primaryText.length;
            const badgeW = Math.max(showBoth ? 74 : 46, maxChars * 6.3 + 12);
            const badgeH = showBoth ? 26 : 17;

            return (
              <Group
                key={`edge-lbl-${idx}`}
                x={labelX}
                y={labelY}
                rotation={displayAngle}
                scaleX={invScale}
                scaleY={invScale}
                listening={false}
              >
                <Rect
                  x={-badgeW / 2}
                  y={-badgeH / 2}
                  width={badgeW}
                  height={badgeH}
                  fill="rgba(255, 255, 255, 0.94)"
                  stroke={isSelected ? '#93C5FD' : '#99F6E4'}
                  strokeWidth={1}
                  cornerRadius={4}
                />
                {showBoth ? (
                  <>
                    <Text
                      x={-badgeW / 2}
                      y={-10}
                      width={badgeW}
                      align="center"
                      text={bearingText}
                      fontSize={9.5}
                      fontFamily="JetBrains Mono, monospace"
                      fontStyle="700"
                      fill={isSelected ? '#1D4ED8' : '#0F766E'}
                    />
                    <Text
                      x={-badgeW / 2}
                      y={1.5}
                      width={badgeW}
                      align="center"
                      text={lengthText}
                      fontSize={9}
                      fontFamily="JetBrains Mono, monospace"
                      fontStyle="600"
                      fill="#475569"
                    />
                  </>
                ) : (
                  <Text
                    x={-badgeW / 2}
                    y={-5}
                    width={badgeW}
                    align="center"
                    text={primaryText}
                    fontSize={10}
                    fontFamily="JetBrains Mono, monospace"
                    fontStyle="600"
                    fill={isSelected ? '#1D4ED8' : '#0F766E'}
                  />
                )}
              </Group>
            );
          })}

        {/* Interactive Midpoint '+' Insert Handles when selected */}
        {isSelected &&
          isSelectMode &&
          lot.points.map((pt, idx) => {
            const next = lot.points[(idx + 1) % lot.points.length];
            const len = Math.hypot(next.x - pt.x, next.y - pt.y);
            if (len < 1.0) return null;
            const mx = metersToPx((pt.x + next.x) / 2);
            const my = metersToPx((pt.y + next.y) / 2);
            const r = 6 / safeScale;
            return (
              <Group
                key={`mid-${idx}`}
                name="selection-handle"
                x={mx}
                y={my}
                onClick={(e) => {
                  e.cancelBubble = true;
                  handleInsertMidpoint(idx);
                }}
                onTap={(e) => {
                  e.cancelBubble = true;
                  handleInsertMidpoint(idx);
                }}
              >
                <Circle
                  radius={r}
                  fill="#EFF6FF"
                  stroke="#2563EB"
                  strokeWidth={1.3 / safeScale}
                />
                <Text
                  x={-r}
                  y={-r * 0.72}
                  width={r * 2}
                  align="center"
                  text="+"
                  fontSize={r * 1.4}
                  fontStyle="700"
                  fill="#1D4ED8"
                  listening={false}
                />
              </Group>
            );
          })}

        {/* Persistent corner handles (directly draggable in Select mode even before selecting) */}
        {lot.points.map((pt, idx) => (
          <Group key={`vtx-${idx}`} name={isSelected ? 'selection-handle' : 'lot-pin'}>
            <Circle
              x={metersToPx(pt.x)}
              y={metersToPx(pt.y)}
              radius={isSelected ? handleRadius : pinRadius}
              hitStrokeWidth={isSelectMode ? 12 / safeScale : 0}
              fill="#FFFFFF"
              stroke={isSelected ? '#1D4ED8' : '#0F766E'}
              strokeWidth={(isSelected ? 2.2 : 1.7) / safeScale}
              draggable={isSelectMode}
              listening={isSelectMode}
              onMouseEnter={(e) => {
                if (!isSelectMode) return;
                const c = e.target.getStage()?.container();
                if (c) c.style.cursor = 'grab';
              }}
              onMouseLeave={(e) => {
                const c = e.target.getStage()?.container();
                if (c) c.style.cursor = '';
              }}
              onClick={(e) => {
                if (!isSelectMode) return;
                e.cancelBubble = true;
                onSelect(e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey);
              }}
              onDragStart={(e) => {
                e.cancelBubble = true;
                onSelect(false);
                onDragStartSnapshot();
              }}
              onDragMove={(e) => handleVertexDragMove(idx, e)}
              onDragEnd={(e) => {
                e.cancelBubble = true;
                onClearSnap?.();
                onCommitSnapshot();
              }}
            />
            {(isSelected || Boolean(lot.showBearings)) && (
              <Group
                x={metersToPx(pt.x) + (isSelected ? handleRadius : pinRadius) + 3 * invScale}
                y={metersToPx(pt.y) - (isSelected ? handleRadius : pinRadius) - 9 * invScale}
                scaleX={invScale}
                scaleY={invScale}
                listening={false}
              >
                <Text
                  text={`${idx + 1}`}
                  fontSize={10}
                  fontFamily="JetBrains Mono, monospace"
                  fontStyle="700"
                  fill={isSelected ? '#1D4ED8' : '#0F766E'}
                />
              </Group>
            )}
          </Group>
        ))}
      </Group>
    );
  }
);

LotBoundaryShape.displayName = 'LotBoundaryShape';
