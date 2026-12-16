import type Konva from 'konva';
import React from 'react';
import { Circle, Group, Line, Rect, Text } from 'react-konva';
import type { CustomBlockShape, FurnitureItem, FurnitureKind } from '../../types/floorplan';
import {
  metersToPx,
  normalizeAngle,
  pxToMeters,
  roundToPrecision,
  snapPointToGrid,
  snapValue,
} from '../../utils/geometry';

interface FurnitureVisualsProps {
  kind: FurnitureKind;
  widthMeters: number;
  heightMeters: number;
  label: string;
  customShapes?: CustomBlockShape[];
  isSelected?: boolean;
}

export const FurnitureVisuals: React.FC<FurnitureVisualsProps> = React.memo(
  ({ kind, widthMeters, heightMeters, label, customShapes, isSelected = false }) => {
    const w = Math.max(24, metersToPx(widthMeters));
    const h = Math.max(24, metersToPx(heightMeters));
    const stroke = isSelected ? '#1D4ED8' : '#475569';
    const subtleStroke = isSelected ? '#60A5FA' : '#94A3B8';

    const renderBed = () => {
      const headboardH = Math.min(14, h * 0.1);
      const pillowCount = widthMeters >= 1.3 ? 2 : 1;
      const pillowGap = 6;
      const pillowAreaW = w - 16;
      const pillowW = (pillowAreaW - (pillowCount - 1) * pillowGap) / pillowCount;
      const pillowH = Math.min(26, h * 0.18);
      const pillowY = -h / 2 + headboardH + 6;
      const duvetY = pillowY + pillowH + 8;

      return (
        <>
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
      const chairSize = Math.min(24, Math.max(14, w * 0.18));
      const chairDepth = Math.min(10, Math.max(6, h * 0.12));
      const chairsPerSide = Math.max(1, Math.min(4, Math.floor(widthMeters / 0.65)));
      const spacing = w / chairsPerSide;

      return (
        <>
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
      const cushions = Math.max(1, Math.min(4, Math.round(widthMeters / 0.72)));
      const cushionW = innerW / cushions;

      return (
        <>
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

    const renderCounter = () => {
      const bays = Math.max(1, Math.min(6, Math.round(widthMeters / 0.6)));
      const bayW = w / bays;
      const splashH = Math.min(7, h * 0.12);
      return (
        <>
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fill={isSelected ? '#EFF6FF' : '#F8FAFC'}
            stroke={stroke}
            strokeWidth={1.6}
            cornerRadius={3}
          />
          {/* Rear backsplash strip */}
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={splashH}
            fill={isSelected ? '#DBEAFE' : '#E2E8F0'}
            stroke={stroke}
            strokeWidth={1}
          />
          {/* Subtle base-cabinet division lines */}
          {Array.from({ length: bays - 1 }).map((_, idx) => {
            const lx = -w / 2 + bayW * (idx + 1);
            return (
              <Line
                key={idx}
                points={[lx, -h / 2 + splashH, lx, h / 2]}
                stroke={subtleStroke}
                strokeWidth={0.9}
                dash={[3, 3]}
              />
            );
          })}
          {/* Front lip line */}
          <Line
            points={[-w / 2 + 2, h / 2 - 4, w / 2 - 2, h / 2 - 4]}
            stroke={subtleStroke}
            strokeWidth={0.9}
          />
        </>
      );
    };

    const renderSink = () => {
      const doubleBasin = widthMeters >= 0.92;
      const padX = Math.max(6, w * 0.08);
      const padTop = Math.max(8, h * 0.18);
      const padBot = Math.max(5, h * 0.12);
      const basinH = Math.max(10, h - padTop - padBot);
      const gap = 6;
      const innerW = Math.max(12, w - padX * 2);
      const basinW = doubleBasin ? (innerW - gap) / 2 : innerW;

      return (
        <>
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fill={isSelected ? '#EFF6FF' : '#F8FAFC'}
            stroke={stroke}
            strokeWidth={1.6}
            cornerRadius={3}
          />
          {/* Backsplash line */}
          <Line
            points={[-w / 2 + 1, -h / 2 + 4, w / 2 - 1, -h / 2 + 4]}
            stroke={subtleStroke}
            strokeWidth={1}
          />
          {/* Left (or single) basin */}
          <Rect
            x={-w / 2 + padX}
            y={-h / 2 + padTop}
            width={basinW}
            height={basinH}
            fill="#FFFFFF"
            stroke={stroke}
            strokeWidth={1.2}
            cornerRadius={4}
          />
          <Circle
            x={-w / 2 + padX + basinW / 2}
            y={-h / 2 + padTop + basinH / 2}
            radius={Math.min(4.5, Math.min(basinW, basinH) * 0.14)}
            fill="#E2E8F0"
            stroke={stroke}
            strokeWidth={1}
          />
          {/* Second basin if wide enough */}
          {doubleBasin && (
            <>
              <Rect
                x={-w / 2 + padX + basinW + gap}
                y={-h / 2 + padTop}
                width={basinW}
                height={basinH}
                fill="#FFFFFF"
                stroke={stroke}
                strokeWidth={1.2}
                cornerRadius={4}
              />
              <Circle
                x={-w / 2 + padX + basinW + gap + basinW / 2}
                y={-h / 2 + padTop + basinH / 2}
                radius={Math.min(4.5, Math.min(basinW, basinH) * 0.14)}
                fill="#E2E8F0"
                stroke={stroke}
                strokeWidth={1}
              />
            </>
          )}
          {/* Faucet base & spout */}
          <Circle
            x={0}
            y={-h / 2 + Math.max(6, padTop * 0.52)}
            radius={2.8}
            fill={stroke}
          />
          <Line
            points={[0, -h / 2 + Math.max(6, padTop * 0.52), 0, -h / 2 + padTop + Math.min(10, basinH * 0.28)]}
            stroke={stroke}
            strokeWidth={2}
            lineCap="round"
          />
        </>
      );
    };

    const renderStove = () => {
      const cols = widthMeters >= 0.88 ? 3 : widthMeters <= 0.6 ? 1 : 2;
      const rows = 2;
      const panelH = Math.max(6, h * 0.16);
      const hobH = h - panelH - 8;
      const hobW = w - 10;
      const cellW = hobW / cols;
      const cellH = hobH / rows;
      const maxR = Math.max(4, Math.min(cellW, cellH) * 0.36);

      return (
        <>
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fill={isSelected ? '#EFF6FF' : '#F8FAFC'}
            stroke={stroke}
            strokeWidth={1.6}
            cornerRadius={3}
          />
          {/* Cooktop hob area */}
          <Rect
            x={-w / 2 + 5}
            y={-h / 2 + 4}
            width={hobW}
            height={hobH}
            fill="#F1F5F9"
            stroke={subtleStroke}
            strokeWidth={1}
            cornerRadius={2}
          />
          {/* Concentric burner rings */}
          {Array.from({ length: rows }).map((_, r) =>
            Array.from({ length: cols }).map((__, c) => {
              const cx = -w / 2 + 5 + cellW * (c + 0.5);
              const cy = -h / 2 + 4 + cellH * (r + 0.5);
              const isLarge = (r + c) % 2 === 0;
              const radius = isLarge ? maxR : maxR * 0.78;
              return (
                <React.Fragment key={`${r}-${c}`}>
                  <Circle
                    x={cx}
                    y={cy}
                    radius={radius}
                    fill="#FFFFFF"
                    stroke={stroke}
                    strokeWidth={1.3}
                  />
                  <Circle
                    x={cx}
                    y={cy}
                    radius={radius * 0.42}
                    fill="#CBD5E1"
                    stroke={stroke}
                    strokeWidth={0.9}
                  />
                </React.Fragment>
              );
            })
          )}
          {/* Front control panel & knobs */}
          <Line
            points={[-w / 2, h / 2 - panelH, w / 2, h / 2 - panelH]}
            stroke={stroke}
            strokeWidth={1.1}
          />
          {Array.from({ length: cols * 2 }).map((_, idx) => {
            const count = cols * 2;
            const kx = -w / 2 + ((idx + 0.5) / count) * w;
            return (
              <Circle
                key={`knob-${idx}`}
                x={kx}
                y={h / 2 - panelH / 2}
                radius={2}
                fill={subtleStroke}
              />
            );
          })}
        </>
      );
    };

    const renderFridge = () => {
      const doorDepth = Math.max(6, h * 0.14);
      const isDouble = widthMeters >= 0.88;
      return (
        <>
          {/* Main cabinet body */}
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fill={isSelected ? '#EFF6FF' : '#F1F5F9'}
            stroke={stroke}
            strokeWidth={1.6}
            cornerRadius={4}
          />
          {/* Front door thickness */}
          <Rect
            x={-w / 2}
            y={h / 2 - doorDepth}
            width={w}
            height={doorDepth}
            fill={isSelected ? '#DBEAFE' : '#FFFFFF'}
            stroke={stroke}
            strokeWidth={1.3}
            cornerRadius={[0, 0, 4, 4]}
          />
          {/* Double-door split & handles */}
          {isDouble ? (
            <>
              <Line
                points={[0, h / 2 - doorDepth, 0, h / 2]}
                stroke={stroke}
                strokeWidth={1.3}
              />
              <Line
                points={[-6, h / 2 + 2.5, -2, h / 2 + 2.5]}
                stroke={stroke}
                strokeWidth={2}
                lineCap="round"
              />
              <Line
                points={[2, h / 2 + 2.5, 6, h / 2 + 2.5]}
                stroke={stroke}
                strokeWidth={2}
                lineCap="round"
              />
            </>
          ) : (
            <Line
              points={[w / 2 - 14, h / 2 + 2.5, w / 2 - 5, h / 2 + 2.5]}
              stroke={stroke}
              strokeWidth={2}
              lineCap="round"
            />
          )}
          {/* Subtle top-down 'REF' technical diagonal corners */}
          <Line
            points={[-w / 2 + 6, -h / 2 + 6, w / 2 - 6, h / 2 - doorDepth - 6]}
            stroke={subtleStroke}
            strokeWidth={0.8}
            opacity={0.45}
          />
          <Line
            points={[w / 2 - 6, -h / 2 + 6, -w / 2 + 6, h / 2 - doorDepth - 6]}
            stroke={subtleStroke}
            strokeWidth={0.8}
            opacity={0.45}
          />
        </>
      );
    };

    const renderCustom = () => {
      const shapes = customShapes ?? [];
      if (shapes.length === 0) {
        return (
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
        );
      }

      const minDim = Math.min(w, h);
      return (
        <>
          {/* Transparent hit surface so entire bounding box is easy to drag/select */}
          <Rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            fill={isSelected ? 'rgba(37, 99, 235, 0.04)' : 'rgba(0,0,0,0.001)'}
          />
          {shapes.map((shape, idx) => {
            if (shape.kind === 'rect') {
              const sStroke =
                shape.stroke === 'transparent'
                  ? undefined
                  : isSelected && shape.stroke === '#475569'
                    ? '#1D4ED8'
                    : (shape.stroke ?? stroke);
              const sFill =
                isSelected && shape.fill === '#F8FAFC'
                  ? '#EFF6FF'
                  : shape.fill === 'transparent'
                    ? undefined
                    : shape.fill;
              return (
                <Rect
                  key={`c-rect-${idx}`}
                  x={-w / 2 + shape.x * w}
                  y={-h / 2 + shape.y * h}
                  width={Math.max(2, shape.w * w)}
                  height={Math.max(2, shape.h * h)}
                  fill={sFill}
                  stroke={sStroke}
                  strokeWidth={shape.strokeWidth ?? 1.2}
                  cornerRadius={shape.cornerRadius ?? 0}
                  dash={shape.dash}
                />
              );
            }
            if (shape.kind === 'circle') {
              const sStroke =
                isSelected && shape.stroke === '#475569'
                  ? '#1D4ED8'
                  : (shape.stroke ?? stroke);
              return (
                <Circle
                  key={`c-circ-${idx}`}
                  x={-w / 2 + shape.cx * w}
                  y={-h / 2 + shape.cy * h}
                  radius={Math.max(1.5, shape.r * minDim)}
                  fill={shape.fill === 'transparent' ? undefined : shape.fill}
                  stroke={sStroke}
                  strokeWidth={shape.strokeWidth ?? 1.2}
                />
              );
            }
            // line
            const pts: number[] = [];
            for (let i = 0; i < shape.points.length; i += 2) {
              pts.push(-w / 2 + shape.points[i] * w, -h / 2 + shape.points[i + 1] * h);
            }
            const sStroke =
              isSelected && shape.stroke === '#475569'
                ? '#1D4ED8'
                : (shape.stroke ?? subtleStroke);
            return (
              <Line
                key={`c-line-${idx}`}
                points={pts}
                stroke={sStroke}
                strokeWidth={shape.strokeWidth ?? 1.1}
                dash={shape.dash}
                lineCap="round"
              />
            );
          })}
        </>
      );
    };

    const showLabel =
      w >= 48 &&
      h >= 34 &&
      kind !== 'stove' &&
      kind !== 'sink';

    const labelY =
      kind === 'bed'
        ? h * 0.1
        : kind === 'fridge'
          ? -h * 0.12
          : -6;

    return (
      <>
        {kind === 'bed' && renderBed()}
        {kind === 'table' && renderTable()}
        {kind === 'sofa' && renderSofa()}
        {kind === 'counter' && renderCounter()}
        {kind === 'sink' && renderSink()}
        {kind === 'stove' && renderStove()}
        {kind === 'fridge' && renderFridge()}
        {kind === 'custom' && renderCustom()}

        {showLabel && (
          <Text
            x={-w / 2 + 4}
            y={labelY}
            width={w - 8}
            align="center"
            text={label}
            fontSize={9.5}
            fontFamily="Inter, sans-serif"
            fontStyle="600"
            wrap="none"
            ellipsis
            fill={isSelected ? '#1D4ED8' : '#475569'}
            listening={false}
          />
        )}
      </>
    );
  }
);

FurnitureVisuals.displayName = 'FurnitureVisuals';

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
  onSnapMoveDelta?: (rawDx: number, rawDy: number, altKey: boolean) => { dx: number; dy: number };
  onClearSnap?: () => void;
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
    onSnapMoveDelta,
    onClearSnap,
    onCommitSnapshot,
    registerNode,
  }) => {
    const dragStartOriginRef = React.useRef<{ x: number; y: number } | null>(null);
    const x = metersToPx(item.x);
    const y = metersToPx(item.y);

    const handleDragMove = (e: Konva.KonvaEventObject<DragEvent>) => {
      const origin = dragStartOriginRef.current ?? { x: item.x, y: item.y };
      const rawPt = {
        x: pxToMeters(e.target.x()),
        y: pxToMeters(e.target.y()),
      };
      const rawDx = rawPt.x - origin.x;
      const rawDy = rawPt.y - origin.y;

      let nextX: number;
      let nextY: number;
      let dx: number;
      let dy: number;

      if (onSnapMoveDelta) {
        const snappedDelta = onSnapMoveDelta(rawDx, rawDy, e.evt.altKey);
        dx = snappedDelta.dx;
        dy = snappedDelta.dy;
        nextX = roundToPrecision(origin.x + dx, 3);
        nextY = roundToPrecision(origin.y + dy, 3);
      } else {
        const useSnap = snapToGrid && !e.evt.altKey;
        const snapped = snapPointToGrid(rawPt, useSnap, 0.25);
        nextX = snapped.x;
        nextY = snapped.y;
        dx = roundToPrecision(snapped.x - origin.x, 3);
        dy = roundToPrecision(snapped.y - origin.y, 3);
      }

      e.target.position({ x: metersToPx(nextX), y: metersToPx(nextY) });
      if (isMultiSelected && onGroupDragMove && dragStartOriginRef.current) {
        onGroupDragMove(dx, dy);
      } else {
        onUpdateLive((f) => ({ ...f, x: nextX, y: nextY }));
      }
    };

    const handleTransformEnd = (e: Konva.KonvaEventObject<Event>) => {
      const node = e.target;
      const scaleX = node.scaleX();
      const scaleY = node.scaleY();
      node.scaleX(1);
      node.scaleY(1);

      const rawW = Math.max(0.35, Math.min(8, item.width * scaleX));
      const rawH = Math.max(0.35, Math.min(8, item.height * scaleY));
      const nextW = snapToGrid ? snapValue(rawW, 0.1) : roundToPrecision(rawW, 2);
      const nextH = snapToGrid ? snapValue(rawH, 0.1) : roundToPrecision(rawH, 2);

      onUpdateLive((f) => ({
        ...f,
        x: roundToPrecision(pxToMeters(node.x()), 3),
        y: roundToPrecision(pxToMeters(node.y()), 3),
        width: Math.max(0.35, nextW),
        height: Math.max(0.35, nextH),
        rotation: normalizeAngle(node.rotation()),
      }));
      onCommitSnapshot();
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
          onClearSnap?.();
          onCommitSnapshot();
        }}
        onTransformStart={() => onDragStartSnapshot()}
        onTransformEnd={handleTransformEnd}
      >
        <FurnitureVisuals
          kind={item.kind}
          widthMeters={item.width}
          heightMeters={item.height}
          label={item.label}
          customShapes={item.customShapes}
          isSelected={isSelected}
        />
      </Group>
    );
  }
);

FurnitureShape.displayName = 'FurnitureShape';
