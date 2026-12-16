import type Konva from 'konva';
import React from 'react';
import { Group, Line, Rect } from 'react-konva';
import type { Point2D, WallItem, WindowItem } from '../../types/floorplan';
import {
  metersToPx,
  normalizeAngle,
  pxToMeters,
  roundToPrecision,
  snapPointToGrid,
  snapPointToNearestWall,
} from '../../utils/geometry';

interface WindowShapeProps {
  win: WindowItem;
  isSelected: boolean;
  isMultiSelected: boolean;
  isSelectMode: boolean;
  snapToGrid: boolean;
  canvasBg: string;
  walls: WallItem[];
  onSelect: (additive: boolean) => void;
  onDragStartSnapshot: () => void;
  onUpdateLive: (updater: (item: WindowItem) => WindowItem) => void;
  onGroupDragMove?: (dxMeters: number, dyMeters: number) => void;
  onSnapMoveDelta?: (rawDx: number, rawDy: number, altKey: boolean) => { dx: number; dy: number };
  onClearSnap?: () => void;
  onCommitSnapshot: () => void;
  registerNode?: (id: string, node: Konva.Group | null) => void;
}

export const WindowShape: React.FC<WindowShapeProps> = React.memo(
  ({
    win,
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
    const x = metersToPx(win.x);
    const y = metersToPx(win.y);
    const w = Math.max(20, metersToPx(win.width));
    const t = Math.max(8, metersToPx(win.thickness));

    const frameStroke = isSelected ? '#1D4ED8' : '#1E293B';
    const glassFill = isSelected ? '#DBEAFE' : '#E0F2FE';
    const mullionStroke = isSelected ? '#2563EB' : '#0284C7';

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
        onUpdateLive((item) => ({
          ...item,
          x: wallSnap.x,
          y: wallSnap.y,
          rotation: wallSnap.rotation,
          thickness: wallSnap.thickness,
        }));
      } else {
        const snapped = snapPointToGrid(rawPt, snapToGrid && !e.evt.altKey, 0.25);
        e.target.position({ x: metersToPx(snapped.x), y: metersToPx(snapped.y) });
        onUpdateLive((item) => ({ ...item, x: snapped.x, y: snapped.y }));
      }
    };

    const handleTransformEnd = (e: Konva.KonvaEventObject<Event>) => {
      const node = e.target;
      const scaleX = node.scaleX();
      node.scaleX(1);
      node.scaleY(1);

      const nextWidth = roundToPrecision(Math.max(0.4, Math.min(6.0, win.width * scaleX)), 2);
      const nextRot = normalizeAngle(node.rotation());
      const nextX = roundToPrecision(pxToMeters(node.x()), 3);
      const nextY = roundToPrecision(pxToMeters(node.y()), 3);

      onUpdateLive((item) => ({
        ...item,
        x: nextX,
        y: nextY,
        width: nextWidth,
        rotation: nextRot,
      }));
      onCommitSnapshot();
    };

    return (
      <Group
        ref={(node) => registerNode?.(win.id, node)}
        id={win.id}
        x={x}
        y={y}
        rotation={win.rotation}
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
          dragStartOriginRef.current = { x: win.x, y: win.y };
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
        {/* Wall opening mask */}
        <Rect
          x={-w / 2}
          y={-t / 2 - 1}
          width={w}
          height={t + 2}
          fill={canvasBg}
        />

        {/* Glass interior fill */}
        <Rect
          x={-w / 2}
          y={-t / 2}
          width={w}
          height={t}
          fill={glassFill}
          stroke={frameStroke}
          strokeWidth={1.6}
        />

        {/* Double-glazing parallel glass panes */}
        <Line
          points={[-w / 2 + 2, -t * 0.16, w / 2 - 2, -t * 0.16]}
          stroke={mullionStroke}
          strokeWidth={1.2}
        />
        <Line
          points={[-w / 2 + 2, t * 0.16, w / 2 - 2, t * 0.16]}
          stroke={mullionStroke}
          strokeWidth={1.2}
        />

        {/* Center mullion if wide enough */}
        {w >= 72 && (
          <Line
            points={[0, -t / 2, 0, t / 2]}
            stroke={frameStroke}
            strokeWidth={1.5}
          />
        )}

        {/* Generous hit target */}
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

WindowShape.displayName = 'WindowShape';
