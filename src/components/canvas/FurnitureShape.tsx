import type Konva from 'konva';
import React from 'react';
import { Group, Line, Rect, Text } from 'react-konva';
import type { FurnitureItem } from '../../types/floorplan';
import {
  metersToPx,
  normalizeAngle,
  pxToMeters,
  roundToPrecision,
  snapPointToGrid,
  snapValue,
} from '../../utils/geometry';

interface FurnitureShapeProps {
  item: FurnitureItem;
  isSelected: boolean;
  isMultiSelected: boolean;
  isSelectMode: boolean;
  snapToGrid: boolean;
  onSelect: (additive: boolean) => void;
  onDragStartSnapshot: () => void;
  onUpdateLive: (updater: (item: FurnitureItem) => FurnitureItem) => void;
  onGroupDragMove?: (dxMeters: number, dyMeters: number) => void;
  onCommitSnapshot: () => void;
  registerNode?: (id: string, node: Konva.Group | null) => void;
}

export const FurnitureShape: React.FC<FurnitureShapeProps> = React.memo(
  ({
    item,
    isSelected,
    isMultiSelected,
    isSelectMode,
    snapToGrid,
    onSelect,
    onDragStartSnapshot,
    onUpdateLive,
    onGroupDragMove,
    onCommitSnapshot,
    registerNode,
  }) => {
    const dragStartOriginRef = React.useRef<{ x: number; y: number } | null>(null);
    const x = metersToPx(item.x);
    const y = metersToPx(item.y);
    const w = Math.max(24, metersToPx(item.width));
    const h = Math.max(24, metersToPx(item.height));

    const stroke = isSelected ? '#1D4ED8' : '#475569';
    const subtleStroke = isSelected ? '#60A5FA' : '#94A3B8';

    const handleDragMove = (e: Konva.KonvaEventObject<DragEvent>) => {
      const rawPt = {
        x: pxToMeters(e.target.x()),
        y: pxToMeters(e.target.y()),
      };
      const useSnap = snapToGrid && !e.evt.altKey;
      const snapped = snapPointToGrid(rawPt, useSnap, 0.25);
      e.target.position({ x: metersToPx(snapped.x), y: metersToPx(snapped.y) });
      if (isMultiSelected && onGroupDragMove && dragStartOriginRef.current) {
        const dx = roundToPrecision(snapped.x - dragStartOriginRef.current.x, 3);
        const dy = roundToPrecision(snapped.y - dragStartOriginRef.current.y, 3);
        onGroupDragMove(dx, dy);
      } else {
        onUpdateLive((f) => ({ ...f, x: snapped.x, y: snapped.y }));
      }
    };

    const handleTransformEnd = (e: Konva.KonvaEventObject<Event>) => {
      const node = e.target;
      const scaleX = node.scaleX();
      const scaleY = node.scaleY();
      node.scaleX(1);
      node.scaleY(1);

      const rawW = Math.max(0.4, Math.min(8, item.width * scaleX));
      const rawH = Math.max(0.4, Math.min(8, item.height * scaleY));
      const nextW = snapToGrid ? snapValue(rawW, 0.1) : roundToPrecision(rawW, 2);
      const nextH = snapToGrid ? snapValue(rawH, 0.1) : roundToPrecision(rawH, 2);

      onUpdateLive((f) => ({
        ...f,
        x: roundToPrecision(pxToMeters(node.x()), 3),
        y: roundToPrecision(pxToMeters(node.y()), 3),
        width: Math.max(0.4, nextW),
        height: Math.max(0.4, nextH),
        rotation: normalizeAngle(node.rotation()),
      }));
      onCommitSnapshot();
    };

    const renderBed = () => {
      const headboardH = Math.min(14, h * 0.1);
      const pillowCount = item.width >= 1.3 ? 2 : 1;
      const pillowGap = 6;
      const pillowAreaW = w - 16;
      const pillowW = (pillowAreaW - (pillowCount - 1) * pillowGap) / pillowCount;
      const pillowH = Math.min(26, h * 0.18);
      const pillowY = -h / 2 + headboardH + 6;
      const duvetY = pillowY + pillowH + 8;

      return (
        <>
          {/* Outer mattress */}
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fill={isSelected ? '#EFF6FF' : '#F8FAFC'}
            stroke={stroke}
            strokeWidth={1.6}
            cornerRadius={4}
          />
          {/* Headboard */}
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={headboardH}
            fill={isSelected ? '#BFDBFE' : '#CBD5E1'}
            stroke={stroke}
            strokeWidth={1.3}
            cornerRadius={[4, 4, 0, 0]}
          />
          {/* Pillows */}
          {Array.from({ length: pillowCount }).map((_, idx) => (
            <Rect
              key={idx}
              x={-w / 2 + 8 + idx * (pillowW + pillowGap)}
              y={pillowY}
              width={Math.max(8, pillowW)}
              height={Math.max(6, pillowH)}
              fill="#FFFFFF"
              stroke={subtleStroke}
              strokeWidth={1.1}
              cornerRadius={4}
            />
          ))}
          {/* Folded duvet line */}
          {duvetY < h / 2 - 10 && (
            <>
              <Rect
                x={-w / 2 + 2}
                y={duvetY}
                width={w - 4}
                height={h / 2 - duvetY - 2}
                fill={isSelected ? 'rgba(59, 130, 246, 0.08)' : '#F1F5F9'}
                cornerRadius={[0, 0, 3, 3]}
              />
              <Line
                points={[-w / 2 + 2, duvetY, w / 2 - 2, duvetY]}
                stroke={subtleStroke}
                strokeWidth={1.2}
              />
              <Line
                points={[-w / 2 + 2, duvetY + 8, w / 2 - 2, duvetY + 8]}
                stroke={subtleStroke}
                strokeWidth={0.9}
                dash={[4, 3]}
              />
            </>
          )}
        </>
      );
    };

    const renderTable = () => {
      // Render architectural dining/work table with subtle tucked chair outlines along top & bottom
      const chairSize = Math.min(24, Math.max(14, w * 0.18));
      const chairDepth = Math.min(10, Math.max(6, h * 0.12));
      const chairsPerSide = Math.max(1, Math.min(4, Math.floor(item.width / 0.65)));
      const spacing = w / chairsPerSide;

      return (
        <>
          {/* Tucked chairs along top & bottom edges */}
          {Array.from({ length: chairsPerSide }).map((_, idx) => {
            const cx = -w / 2 + spacing * (idx + 0.5) - chairSize / 2;
            return (
              <React.Fragment key={idx}>
                <Rect
                  x={cx}
                  y={-h / 2 - chairDepth * 0.55}
                  width={chairSize}
                  height={chairDepth}
                  fill="#F8FAFC"
                  stroke={subtleStroke}
                  strokeWidth={1.1}
                  cornerRadius={[3, 3, 0, 0]}
                />
                <Rect
                  x={cx}
                  y={h / 2 - chairDepth * 0.45}
                  width={chairSize}
                  height={chairDepth}
                  fill="#F8FAFC"
                  stroke={subtleStroke}
                  strokeWidth={1.1}
                  cornerRadius={[0, 0, 3, 3]}
                />
              </React.Fragment>
            );
          })}
          {/* Tabletop */}
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fill={isSelected ? '#EFF6FF' : '#FAF6F0'}
            stroke={stroke}
            strokeWidth={1.6}
            cornerRadius={5}
          />
          {/* Inner bevel */}
          <Rect
            x={-w / 2 + 5}
            y={-h / 2 + 5}
            width={Math.max(4, w - 10)}
            height={Math.max(4, h - 10)}
            stroke={subtleStroke}
            strokeWidth={0.8}
            cornerRadius={3}
            opacity={0.7}
          />
        </>
      );
    };

    const renderSofa = () => {
      const backDepth = Math.min(18, h * 0.26);
      const armW = Math.min(16, w * 0.12);
      const innerW = Math.max(10, w - armW * 2);
      const cushions = Math.max(1, Math.min(4, Math.round(item.width / 0.72)));
      const cushionW = innerW / cushions;

      return (
        <>
          {/* Base frame */}
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fill={isSelected ? '#EFF6FF' : '#F4F5F7'}
            stroke={stroke}
            strokeWidth={1.6}
            cornerRadius={6}
          />
          {/* Backrest */}
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={backDepth}
            fill={isSelected ? '#DBEAFE' : '#E2E8F0'}
            stroke={stroke}
            strokeWidth={1.3}
            cornerRadius={[6, 6, 2, 2]}
          />
          {/* Left & Right armrests */}
          <Rect
            x={-w / 2}
            y={-h / 2 + backDepth - 2}
            width={armW}
            height={h - backDepth + 2}
            fill={isSelected ? '#DBEAFE' : '#E2E8F0'}
            stroke={stroke}
            strokeWidth={1.2}
            cornerRadius={[0, 0, 2, 6]}
          />
          <Rect
            x={w / 2 - armW}
            y={-h / 2 + backDepth - 2}
            width={armW}
            height={h - backDepth + 2}
            fill={isSelected ? '#DBEAFE' : '#E2E8F0'}
            stroke={stroke}
            strokeWidth={1.2}
            cornerRadius={[0, 0, 6, 2]}
          />
          {/* Cushion divisions */}
          {Array.from({ length: cushions - 1 }).map((_, idx) => {
            const lx = -w / 2 + armW + cushionW * (idx + 1);
            return (
              <Line
                key={idx}
                points={[lx, -h / 2 + backDepth, lx, h / 2 - 2]}
                stroke={subtleStroke}
                strokeWidth={1.1}
              />
            );
          })}
        </>
      );
    };

    return (
      <Group
        ref={(node) => registerNode?.(item.id, node)}
        id={item.id}
        x={x}
        y={y}
        rotation={item.rotation}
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
          dragStartOriginRef.current = { x: item.x, y: item.y };
          if (!isSelected) onSelect(false);
          onDragStartSnapshot();
        }}
        onDragMove={handleDragMove}
        onDragEnd={() => {
          dragStartOriginRef.current = null;
          onCommitSnapshot();
        }}
        onTransformStart={() => onDragStartSnapshot()}
        onTransformEnd={handleTransformEnd}
      >
        {item.kind === 'bed' && renderBed()}
        {item.kind === 'table' && renderTable()}
        {item.kind === 'sofa' && renderSofa()}

        {/* Subtle centered furniture label */}
        {w >= 54 && h >= 36 && (
          <Text
            x={-w / 2 + 4}
            y={item.kind === 'bed' ? h * 0.1 : -6}
            width={w - 8}
            align="center"
            text={item.label}
            fontSize={10}
            fontFamily="Inter, sans-serif"
            fontStyle="500"
            fill={isSelected ? '#1D4ED8' : '#64748B'}
            listening={false}
          />
        )}
      </Group>
    );
  }
);

FurnitureShape.displayName = 'FurnitureShape';
