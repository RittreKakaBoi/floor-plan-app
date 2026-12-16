import type Konva from 'konva';
import React from 'react';
import { Arc, Group, Line, Rect } from 'react-konva';
import type { DoorItem, Point2D, WallItem } from '../../types/floorplan';
import {
  metersToPx,
  normalizeAngle,
  pxToMeters,
  roundToPrecision,
  snapPointToGrid,
  snapPointToNearestWall,
} from '../../utils/geometry';

interface DoorShapeProps {
  door: DoorItem;
  isSelected: boolean;
  isMultiSelected: boolean;
  isSelectMode: boolean;
  snapToGrid: boolean;
  canvasBg: string;
  walls: WallItem[];
  onSelect: (additive: boolean) => void;
  onDragStartSnapshot: () => void;
  onUpdateLive: (updater: (item: DoorItem) => DoorItem) => void;
  onGroupDragMove?: (dxMeters: number, dyMeters: number) => void;
  onSnapMoveDelta?: (rawDx: number, rawDy: number, altKey: boolean) => { dx: number; dy: number };
  onClearSnap?: () => void;
  onCommitSnapshot: () => void;
  registerNode?: (id: string, node: Konva.Group | null) => void;
}

export const DoorShape: React.FC<DoorShapeProps> = React.memo(
  ({
    door,
    isSelected,
    isMultiSelected,
    isSelectMode,
    snapToGrid,
    canvasBg,
    walls,
    onSelect,
    onDragStartSnapshot,
    onUpdateLive,
    onGroupDragMove,
    onSnapMoveDelta,
    onClearSnap,
    onCommitSnapshot,
    registerNode,
  }) => {
    const dragStartOriginRef = React.useRef<{ x: number; y: number } | null>(null);
    const x = metersToPx(door.x);
    const y = metersToPx(door.y);
    const w = Math.max(20, metersToPx(door.width));
    const t = Math.max(8, metersToPx(door.thickness));
    const openAngle = Math.max(15, Math.min(180, door.openAngle));

    const hingeX = door.swingDirection === 'left' ? -w / 2 : w / 2;
    const dirY = door.swingInward ? -1 : 1;

    // Compute Konva Arc rotation (clockwise in screen space) and open leaf tip coordinates
    let arcRotation: number;
    let leafAngleDeg: number;

    if (door.swingDirection === 'left') {
      if (dirY === 1) {
        arcRotation = 0;
        leafAngleDeg = openAngle;
      } else {
        arcRotation = -openAngle;
        leafAngleDeg = -openAngle;
      }
    } else {
      if (dirY === 1) {
        arcRotation = 180 - openAngle;
        leafAngleDeg = 180 - openAngle;
      } else {
        arcRotation = 180;
        leafAngleDeg = 180 + openAngle;
      }
    }

    const leafRad = (leafAngleDeg * Math.PI) / 180;
    const tipX = hingeX + Math.cos(leafRad) * w;
    const tipY = Math.sin(leafRad) * w;

    const accentStroke = isSelected ? '#1D4ED8' : '#334155';
    const arcStroke = isSelected ? '#2563EB' : '#64748B';

    const handleDragMove = (e: Konva.KonvaEventObject<DragEvent>) => {
      const rawPt: Point2D = {
        x: pxToMeters(e.target.x()),
        y: pxToMeters(e.target.y()),
      };
      if (isMultiSelected && onGroupDragMove && dragStartOriginRef.current) {
        const origin = dragStartOriginRef.current;
        let dx: number;
        let dy: number;
        if (onSnapMoveDelta) {
          const snappedDelta = onSnapMoveDelta(rawPt.x - origin.x, rawPt.y - origin.y, e.evt.altKey);
          dx = snappedDelta.dx;
          dy = snappedDelta.dy;
        } else {
          const snapped = snapPointToGrid(rawPt, snapToGrid && !e.evt.altKey, 0.25);
          dx = roundToPrecision(snapped.x - origin.x, 3);
          dy = roundToPrecision(snapped.y - origin.y, 3);
        }
        e.target.position({ x: metersToPx(origin.x + dx), y: metersToPx(origin.y + dy) });
        onGroupDragMove(dx, dy);
        return;
      }

      const wallSnap = !e.evt.altKey ? snapPointToNearestWall(rawPt, walls, 0.45, true) : null;
      if (wallSnap) {
        e.target.position({ x: metersToPx(wallSnap.x), y: metersToPx(wallSnap.y) });
        e.target.rotation(wallSnap.rotation);
        onUpdateLive((d) => ({
          ...d,
          x: wallSnap.x,
          y: wallSnap.y,
          rotation: wallSnap.rotation,
          thickness: wallSnap.thickness,
        }));
      } else {
        const snapped = snapPointToGrid(rawPt, snapToGrid && !e.evt.altKey, 0.25);
        e.target.position({ x: metersToPx(snapped.x), y: metersToPx(snapped.y) });
        onUpdateLive((d) => ({ ...d, x: snapped.x, y: snapped.y }));
      }
    };

    const handleTransformEnd = (e: Konva.KonvaEventObject<Event>) => {
      const node = e.target;
      const scaleX = node.scaleX();
      node.scaleX(1);
      node.scaleY(1);

      const nextWidth = roundToPrecision(Math.max(0.5, Math.min(2.5, door.width * scaleX)), 2);
      const nextRot = normalizeAngle(node.rotation());
      const nextX = roundToPrecision(pxToMeters(node.x()), 3);
      const nextY = roundToPrecision(pxToMeters(node.y()), 3);

      onUpdateLive((d) => ({
        ...d,
        x: nextX,
        y: nextY,
        width: nextWidth,
        rotation: nextRot,
      }));
      onCommitSnapshot();
    };

    return (
      <Group
        ref={(node) => registerNode?.(door.id, node)}
        id={door.id}
        x={x}
        y={y}
        rotation={door.rotation}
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
        onDragStart={() => {
          dragStartOriginRef.current = { x: door.x, y: door.y };
          if (!isSelected) onSelect(false);
          onDragStartSnapshot();
        }}
        onDragMove={handleDragMove}
        onDragEnd={() => {
          dragStartOriginRef.current = null;
          onClearSnap?.();
          onCommitSnapshot();
        }}
        onTransformStart={() => onDragStartSnapshot()}
        onTransformEnd={handleTransformEnd}
      >
        {/* Wall cut-out mask */}
        <Rect
          x={-w / 2}
          y={-t / 2 - 1}
          width={w}
          height={t + 2}
          fill={canvasBg}
        />

        {/* Subtle swing sector fill */}
        <Arc
          x={hingeX}
          y={0}
          innerRadius={0}
          outerRadius={w}
          angle={openAngle}
          rotation={arcRotation}
          fill={isSelected ? 'rgba(37, 99, 235, 0.10)' : 'rgba(15, 23, 42, 0.035)'}
          stroke={arcStroke}
          strokeWidth={1.1}
          dash={[4, 3]}
        />

        {/* Door jambs on both edges of opening */}
        <Rect
          x={-w / 2 - 2}
          y={-t / 2}
          width={4}
          height={t}
          fill={accentStroke}
        />
        <Rect
          x={w / 2 - 2}
          y={-t / 2}
          width={4}
          height={t}
          fill={accentStroke}
        />

        {/* Door leaf panel */}
        <Line
          points={[hingeX, 0, tipX, tipY]}
          stroke={accentStroke}
          strokeWidth={3.5}
          lineCap="round"
        />

        {/* Hinge pin dot */}
        <Rect
          x={hingeX - 2}
          y={-2}
          width={4}
          height={4}
          fill={isSelected ? '#1D4ED8' : '#0F172A'}
          cornerRadius={1}
        />

        {/* Invisible generous hit area along opening */}
        <Rect
          x={-w / 2}
          y={-t / 2 - 4}
          width={w}
          height={t + 8}
          fill="transparent"
        />
      </Group>
    );
  }
);

DoorShape.displayName = 'DoorShape';
