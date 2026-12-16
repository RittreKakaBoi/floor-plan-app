import type Konva from 'konva';
import React from 'react';
import { Group, Rect, Text } from 'react-konva';
import type { RoomLabelItem } from '../../types/floorplan';
import {
  metersToPx,
  normalizeAngle,
  pxToMeters,
  roundToPrecision,
  snapPointToGrid,
} from '../../utils/geometry';

interface RoomLabelShapeProps {
  label: RoomLabelItem;
  isSelected: boolean;
  isSelectMode: boolean;
  snapToGrid: boolean;
  onSelect: () => void;
  onDragStartSnapshot: () => void;
  onUpdateLive: (updater: (item: RoomLabelItem) => RoomLabelItem) => void;
  onCommitSnapshot: () => void;
  onRequestEdit?: () => void;
  registerNode?: (id: string, node: Konva.Group | null) => void;
}

export const RoomLabelShape: React.FC<RoomLabelShapeProps> = React.memo(
  ({
    label,
    isSelected,
    isSelectMode,
    snapToGrid,
    onSelect,
    onDragStartSnapshot,
    onUpdateLive,
    onCommitSnapshot,
    onRequestEdit,
    registerNode,
  }) => {
    const x = metersToPx(label.x);
    const y = metersToPx(label.y);
    const boxW = Math.max(120, label.text.length * (label.fontSize * 0.78) + 20);
    const hasSub = label.sublabel.trim().length > 0;
    const boxH = hasSub ? label.fontSize * 2.45 + 10 : label.fontSize * 1.55 + 8;

    const handleDragMove = (e: Konva.KonvaEventObject<DragEvent>) => {
      const rawPt = {
        x: pxToMeters(e.target.x()),
        y: pxToMeters(e.target.y()),
      };
      const snapped = snapPointToGrid(rawPt, snapToGrid && !e.evt.altKey, 0.25);
      e.target.position({ x: metersToPx(snapped.x), y: metersToPx(snapped.y) });
      onUpdateLive((l) => ({ ...l, x: snapped.x, y: snapped.y }));
    };

    const handleTransformEnd = (e: Konva.KonvaEventObject<Event>) => {
      const node = e.target;
      node.scaleX(1);
      node.scaleY(1);
      onUpdateLive((l) => ({
        ...l,
        x: roundToPrecision(pxToMeters(node.x()), 3),
        y: roundToPrecision(pxToMeters(node.y()), 3),
        rotation: normalizeAngle(node.rotation()),
      }));
      onCommitSnapshot();
    };

    return (
      <Group
        ref={(node) => registerNode?.(label.id, node)}
        id={label.id}
        x={x}
        y={y}
        rotation={label.rotation}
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
        onDblClick={(e) => {
          if (!isSelectMode) return;
          e.cancelBubble = true;
          onSelect();
          onRequestEdit?.();
        }}
        onDragStart={() => {
          onSelect();
          onDragStartSnapshot();
        }}
        onDragMove={handleDragMove}
        onDragEnd={() => onCommitSnapshot()}
        onTransformStart={() => onDragStartSnapshot()}
        onTransformEnd={handleTransformEnd}
      >
        <Rect
          x={-boxW / 2}
          y={-boxH / 2}
          width={boxW}
          height={boxH}
          fill={isSelected ? 'rgba(239, 246, 255, 0.9)' : 'rgba(250, 250, 248, 0.75)'}
          stroke={isSelected ? '#2563EB' : 'transparent'}
          strokeWidth={1.2}
          dash={isSelected ? [4, 3] : undefined}
          cornerRadius={6}
        />
        <Text
          x={-boxW / 2}
          y={hasSub ? -boxH / 2 + 5 : -label.fontSize * 0.55}
          width={boxW}
          align="center"
          text={label.text || 'ROOM'}
          fontSize={label.fontSize}
          fontFamily="Inter, sans-serif"
          fontStyle="700"
          letterSpacing={1.1}
          fill={isSelected ? '#1D4ED8' : '#1E293B'}
        />
        {hasSub && (
          <Text
            x={-boxW / 2}
            y={-boxH / 2 + label.fontSize + 9}
            width={boxW}
            align="center"
            text={label.sublabel}
            fontSize={Math.max(10, label.fontSize - 2)}
            fontFamily="JetBrains Mono, monospace"
            fill={isSelected ? '#2563EB' : '#64748B'}
          />
        )}
      </Group>
    );
  }
);

RoomLabelShape.displayName = 'RoomLabelShape';
