import type Konva from 'konva';
import React, { useRef, useState } from 'react';
import { Circle, Group, Line, Rect, Text } from 'react-konva';
import type { Point2D, WallItem } from '../../types/floorplan';
import {
  formatMeters,
  getWallAngleDeg,
  getWallLength,
  metersToPx,
  pxToMeters,
  roundToPrecision,
  snapPointToGrid,
  type ExtensionAxis,
} from '../../utils/geometry';

interface WallShapeProps {
  wall: WallItem;
  isSelected: boolean;
  isMultiSelected: boolean;
  isSelectMode: boolean;
  showDimensions: boolean;
  snapToGrid: boolean;
  scale: number;
  allWalls: WallItem[];
  onSelect: (additive: boolean) => void;
  onDragStartSnapshot: () => void;
  onUpdateLive: (updater: (item: WallItem) => WallItem) => void;
  onGroupDragMove?: (dxMeters: number, dyMeters: number) => void;
  onGroupDragEnd?: (dxMeters: number, dyMeters: number) => void;
  onCommitSnapshot: () => void;
  onSnapEndpoint: (
    rawPt: Point2D,
    excludeId: string,
    anchor: Point2D,
    modifiers: { altKey: boolean; shiftKey: boolean },
    extensionAxis: ExtensionAxis | null
  ) => Point2D;
  onSnapMoveDelta?: (rawDx: number, rawDy: number, altKey: boolean) => { dx: number; dy: number };
  onClearSnap?: () => void;
}

export const WallShape: React.FC<WallShapeProps> = React.memo(
  ({
    wall,
    isSelected,
    isMultiSelected,
    isSelectMode,
    showDimensions,
    snapToGrid,
    scale,
    onSelect,
    onDragStartSnapshot,
    onUpdateLive,
    onGroupDragMove,
    onGroupDragEnd,
    onCommitSnapshot,
    onSnapEndpoint,
    onSnapMoveDelta,
    onClearSnap,
  }) => {
    const [isWallHovered, setIsWallHovered] = useState(false);
    const [hoveredEnd, setHoveredEnd] = useState<'start' | 'end' | null>(null);
    const [draggingEnd, setDraggingEnd] = useState<'start' | 'end' | null>(null);
    const dragAxisRef = useRef<ExtensionAxis | null>(null);

    const x1 = metersToPx(wall.x1);
    const y1 = metersToPx(wall.y1);
    const x2 = metersToPx(wall.x2);
    const y2 = metersToPx(wall.y2);
    const thicknessPx = Math.max(4, metersToPx(wall.thickness));
    const wallLenPx = Math.hypot(x2 - x1, y2 - y1);

    const lengthMeters = getWallLength(wall);
    const angleDeg = getWallAngleDeg(wall);

    // Compute upright dimension badge position offset perpendicular to wall
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    const rad = (angleDeg * Math.PI) / 180;
    let displayAngle = angleDeg;
    if (displayAngle > 90 && displayAngle < 270) {
      displayAngle = (displayAngle + 180) % 360;
    }
    const labelOffset = thicknessPx / 2 + 14 / Math.min(scale, 1.4);
    const nx = -Math.sin(rad);
    const ny = Math.cos(rad);
    const sign = ny > 0.01 ? -1 : 1;
    const labelX = midX + nx * labelOffset * sign;
    const labelY = midY + ny * labelOffset * sign;
    const labelText =
      draggingEnd !== null
        ? `${formatMeters(lengthMeters)} · ${Math.round(angleDeg)}°`
        : formatMeters(lengthMeters);
    const badgeWidth = Math.max(46, labelText.length * 6.8 + 12);
    const badgeHeight = draggingEnd !== null ? 20 : 17;

    const setStageCursor = (e: Konva.KonvaEventObject<MouseEvent>, cursor: string) => {
      const container = e.target.getStage()?.container();
      if (container) container.style.cursor = cursor;
    };

    const handleBodyDragStart = () => {
      if (!isSelected) onSelect(false);
      onDragStartSnapshot();
    };

    const resolveBodyDelta = (rawDx: number, rawDy: number, altKey: boolean) => {
      if (onSnapMoveDelta) {
        return onSnapMoveDelta(rawDx, rawDy, altKey);
      }
      const useSnap = snapToGrid && !altKey;
      const snappedStart = snapPointToGrid({ x: wall.x1 + rawDx, y: wall.y1 + rawDy }, useSnap);
      return {
        dx: roundToPrecision(snappedStart.x - wall.x1, 3),
        dy: roundToPrecision(snappedStart.y - wall.y1, 3),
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

      onUpdateLive((w) => ({
        ...w,
        x1: roundToPrecision(w.x1 + deltaX, 3),
        y1: roundToPrecision(w.y1 + deltaY, 3),
        x2: roundToPrecision(w.x2 + deltaX, 3),
        y2: roundToPrecision(w.y2 + deltaY, 3),
      }));
      onCommitSnapshot();
    };

    const handleEndpointDragStart = (
      which: 'start' | 'end',
      e: Konva.KonvaEventObject<DragEvent>
    ) => {
      e.cancelBubble = true;
      onSelect(false);
      onDragStartSnapshot();
      setDraggingEnd(which);

      // Lock the original wall axis at drag start so extending/shortening stays dead-straight
      const anchor: Point2D =
        which === 'start' ? { x: wall.x2, y: wall.y2 } : { x: wall.x1, y: wall.y1 };
      const moving: Point2D =
        which === 'start' ? { x: wall.x1, y: wall.y1 } : { x: wall.x2, y: wall.y2 };
      const len = Math.hypot(moving.x - anchor.x, moving.y - anchor.y);
      dragAxisRef.current =
        len > 1e-4
          ? {
              origin: anchor,
              angleRad: Math.atan2(moving.y - anchor.y, moving.x - anchor.x),
            }
          : null;
    };

    const handleEndpointDragMove = (
      which: 'start' | 'end',
      e: Konva.KonvaEventObject<DragEvent>
    ) => {
      e.cancelBubble = true;
      const rawPt: Point2D = {
        x: pxToMeters(e.target.x()),
        y: pxToMeters(e.target.y()),
      };
      const anchor: Point2D =
        which === 'start' ? { x: wall.x2, y: wall.y2 } : { x: wall.x1, y: wall.y1 };
      const snapped = onSnapEndpoint(
        rawPt,
        wall.id,
        anchor,
        {
          altKey: e.evt.altKey,
          shiftKey: e.evt.shiftKey,
        },
        dragAxisRef.current
      );

      e.target.position({ x: metersToPx(snapped.x), y: metersToPx(snapped.y) });
      onUpdateLive((w) =>
        which === 'start'
          ? { ...w, x1: snapped.x, y1: snapped.y }
          : { ...w, x2: snapped.x, y2: snapped.y }
      );
    };

    const handleEndpointDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
      e.cancelBubble = true;
      dragAxisRef.current = null;
      setDraggingEnd(null);
      onClearSnap?.();
      onCommitSnapshot();
    };

    const handleRadius = 6.5 / Math.sqrt(scale);
    // Modest hit radius on unselected walls so the middle of short walls remains easy to drag
    const endpointHitRadius = Math.min(11 / Math.sqrt(scale), Math.max(7, wallLenPx * 0.25));
    const showHandlesVisually = isSelected || isWallHovered || hoveredEnd !== null || draggingEnd !== null;

    const renderEndpointGrip = (which: 'start' | 'end', cx: number, cy: number) => {
      const isActive = hoveredEnd === which || draggingEnd === which;
      return (
        <Circle
          key={`ep-${which}`}
          name="selection-handle"
          x={cx}
          y={cy}
          radius={isActive ? handleRadius * 1.2 : handleRadius}
          hitStrokeWidth={endpointHitRadius}
          fill={isActive ? '#1D4ED8' : '#FFFFFF'}
          stroke={isActive ? '#FFFFFF' : '#1D4ED8'}
          strokeWidth={(isActive ? 2.4 : 2) / Math.sqrt(scale)}
          opacity={showHandlesVisually ? 1 : 0}
          draggable
          onClick={(e) => {
            e.cancelBubble = true;
            onSelect(e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey);
          }}
          onTap={(e) => {
            e.cancelBubble = true;
            onSelect(false);
          }}
          onMouseEnter={(e) => {
            setHoveredEnd(which);
            setStageCursor(e, 'grab');
          }}
          onMouseLeave={(e) => {
            setHoveredEnd((prev) => (prev === which ? null : prev));
            setStageCursor(e, '');
          }}
          onDragStart={(e) => handleEndpointDragStart(which, e)}
          onDragMove={(e) => handleEndpointDragMove(which, e)}
          onDragEnd={handleEndpointDragEnd}
        />
      );
    };

    return (
      <Group name="wall-group">
        <Group
          draggable={isSelectMode}
          onMouseEnter={() => {
            if (isSelectMode) setIsWallHovered(true);
          }}
          onMouseLeave={() => setIsWallHovered(false)}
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
              points={[x1, y1, x2, y2]}
              stroke="#2563EB"
              strokeWidth={thicknessPx + 6 / scale}
              lineCap="square"
              opacity={0.28}
              listening={false}
            />
          )}

          {/* Main architectural wall fill */}
          <Line
            points={[x1, y1, x2, y2]}
            stroke={isSelected ? '#1E3A8A' : '#1E293B'}
            strokeWidth={thicknessPx}
            lineCap="square"
            hitStrokeWidth={Math.max(thicknessPx + 10, 18)}
          />

          {/* Subtle architectural core line */}
          <Line
            points={[x1, y1, x2, y2]}
            stroke={isSelected ? '#3B82F6' : '#334155'}
            strokeWidth={Math.max(1, thicknessPx - 4)}
            lineCap="butt"
            listening={false}
          />
        </Group>

        {/* Upright metric dimension label (always visible while extending/shortening an endpoint) */}
        {(showDimensions || draggingEnd !== null) && lengthMeters >= 0.25 && (
          <Group
            x={labelX}
            y={labelY}
            rotation={displayAngle}
            scaleX={1 / Math.max(0.75, Math.min(scale, 1.35))}
            scaleY={1 / Math.max(0.75, Math.min(scale, 1.35))}
            listening={false}
          >
            <Rect
              x={-badgeWidth / 2}
              y={-badgeHeight / 2}
              width={badgeWidth}
              height={badgeHeight}
              fill={
                draggingEnd !== null
                  ? '#0F172A'
                  : isSelected
                    ? '#1D4ED8'
                    : 'rgba(255, 255, 255, 0.92)'
              }
              stroke={
                draggingEnd !== null ? '#0F172A' : isSelected ? '#1D4ED8' : '#CBD5E1'
              }
              strokeWidth={0.8}
              cornerRadius={4}
            />
            <Text
              x={-badgeWidth / 2}
              y={-badgeHeight / 2 + (draggingEnd !== null ? 4.5 : 3.5)}
              width={badgeWidth}
              align="center"
              text={labelText}
              fontSize={draggingEnd !== null ? 10.5 : 10}
              fontFamily="JetBrains Mono, monospace"
              fontStyle="600"
              fill={isSelected || draggingEnd !== null ? '#FFFFFF' : '#334155'}
            />
          </Group>
        )}

        {/* Direct click-and-drag endpoint grips in Select mode (revealed on hover or selection) */}
        {isSelectMode && (
          <>
            {renderEndpointGrip('start', x1, y1)}
            {renderEndpointGrip('end', x2, y2)}
          </>
        )}
      </Group>
    );
  }
);

WallShape.displayName = 'WallShape';
