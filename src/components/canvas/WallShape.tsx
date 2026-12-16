import type Konva from 'konva';
import React from 'react';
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
} from '../../utils/geometry';

interface WallShapeProps {
  wall: WallItem;
  isSelected: boolean;
  isSelectMode: boolean;
  showDimensions: boolean;
  snapToGrid: boolean;
  scale: number;
  allWalls: WallItem[];
  onSelect: () => void;
  onDragStartSnapshot: () => void;
  onUpdateLive: (updater: (item: WallItem) => WallItem) => void;
  onCommitSnapshot: () => void;
  onSnapEndpoint: (rawPt: Point2D, excludeId: string) => Point2D;
}

export const WallShape: React.FC<WallShapeProps> = React.memo(
  ({
    wall,
    isSelected,
    isSelectMode,
    showDimensions,
    snapToGrid,
    scale,
    onSelect,
    onDragStartSnapshot,
    onUpdateLive,
    onCommitSnapshot,
    onSnapEndpoint,
  }) => {
    const x1 = metersToPx(wall.x1);
    const y1 = metersToPx(wall.y1);
    const x2 = metersToPx(wall.x2);
    const y2 = metersToPx(wall.y2);
    const thicknessPx = Math.max(4, metersToPx(wall.thickness));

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
    // Keep offset consistently "above" visually
    const sign = ny > 0.01 ? -1 : 1;
    const labelX = midX + nx * labelOffset * sign;
    const labelY = midY + ny * labelOffset * sign;
    const labelText = formatMeters(lengthMeters);
    const badgeWidth = Math.max(44, labelText.length * 6.8 + 10);
    const badgeHeight = 17;

    const handleBodyDragStart = () => {
      onSelect();
      onDragStartSnapshot();
    };

    const handleBodyDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
      const dxMeters = pxToMeters(e.target.x());
      const dyMeters = pxToMeters(e.target.y());
      e.target.position({ x: 0, y: 0 });

      const useSnap = snapToGrid && !e.evt.altKey;
      const snappedStart = snapPointToGrid(
        { x: wall.x1 + dxMeters, y: wall.y1 + dyMeters },
        useSnap
      );
      const deltaX = roundToPrecision(snappedStart.x - wall.x1, 3);
      const deltaY = roundToPrecision(snappedStart.y - wall.y1, 3);

      onUpdateLive((w) => ({
        ...w,
        x1: roundToPrecision(w.x1 + deltaX, 3),
        y1: roundToPrecision(w.y1 + deltaY, 3),
        x2: roundToPrecision(w.x2 + deltaX, 3),
        y2: roundToPrecision(w.y2 + deltaY, 3),
      }));
      onCommitSnapshot();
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
      const snapped = e.evt.altKey
        ? { x: roundToPrecision(rawPt.x, 2), y: roundToPrecision(rawPt.y, 2) }
        : onSnapEndpoint(rawPt, wall.id);

      e.target.position({ x: metersToPx(snapped.x), y: metersToPx(snapped.y) });
      onUpdateLive((w) =>
        which === 'start'
          ? { ...w, x1: snapped.x, y1: snapped.y }
          : { ...w, x2: snapped.x, y2: snapped.y }
      );
    };

    const handleRadius = 6 / Math.sqrt(scale);

    return (
      <Group name="wall-group">
        <Group
          draggable={isSelectMode}
          onClick={(e) => {
            if (!isSelectMode) return;
            e.cancelBubble = true;
            onSelect();
          }}
          onTap={(e) => {
            if (!isSelectMode) return;
            e.cancelBubble = true;
            onSelect();
          }}
          onDragStart={handleBodyDragStart}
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

        {/* Upright metric dimension label */}
        {showDimensions && lengthMeters >= 0.35 && (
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
              fill={isSelected ? '#1D4ED8' : 'rgba(255, 255, 255, 0.92)'}
              stroke={isSelected ? '#1D4ED8' : '#CBD5E1'}
              strokeWidth={0.8}
              cornerRadius={4}
            />
            <Text
              x={-badgeWidth / 2}
              y={-badgeHeight / 2 + 3.5}
              width={badgeWidth}
              align="center"
              text={labelText}
              fontSize={10}
              fontFamily="JetBrains Mono, monospace"
              fontStyle="600"
              fill={isSelected ? '#FFFFFF' : '#334155'}
            />
          </Group>
        )}

        {/* Interactive endpoint handles when selected */}
        {isSelected && isSelectMode && (
          <>
            <Circle
              name="selection-handle"
              x={x1}
              y={y1}
              radius={handleRadius}
              fill="#FFFFFF"
              stroke="#1D4ED8"
              strokeWidth={2 / Math.sqrt(scale)}
              draggable
              onDragStart={(e) => {
                e.cancelBubble = true;
                onDragStartSnapshot();
              }}
              onDragMove={(e) => handleEndpointDragMove('start', e)}
              onDragEnd={(e) => {
                e.cancelBubble = true;
                onCommitSnapshot();
              }}
            />
            <Circle
              name="selection-handle"
              x={x2}
              y={y2}
              radius={handleRadius}
              fill="#FFFFFF"
              stroke="#1D4ED8"
              strokeWidth={2 / Math.sqrt(scale)}
              draggable
              onDragStart={(e) => {
                e.cancelBubble = true;
                onDragStartSnapshot();
              }}
              onDragMove={(e) => handleEndpointDragMove('end', e)}
              onDragEnd={(e) => {
                e.cancelBubble = true;
                onCommitSnapshot();
              }}
            />
          </>
        )}
      </Group>
    );
  }
);

WallShape.displayName = 'WallShape';
