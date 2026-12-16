import React from 'react';
import { Group, Line, Rect, RegularPolygon, Text } from 'react-konva';
import { metersToPx, type SnapKind, type SnapResult } from '../../utils/geometry';

interface SnapOverlayProps {
  snap: SnapResult | null;
  scale: number;
}

const SNAP_COLORS: Record<SnapKind, string> = {
  endpoint: '#059669', // Emerald square (AutoCAD END)
  intersection: '#D97706', // Amber X-cross (AutoCAD INT)
  midpoint: '#0284C7', // Sky triangle (AutoCAD MID)
  perpendicular: '#1D4ED8', // Cobalt right-angle (AutoCAD PER)
  'nearest-wall': '#0F766E', // Teal diamond (AutoCAD NEA)
  'nearest-lot': '#0F766E',
  extension: '#059669', // Emerald collinear extension (AutoCAD EXT)
  alignment: '#0284C7', // Sky tracking crosshair (AutoCAD OTRACK)
  grid: '#64748B',
  none: '#64748B',
};

export const SnapOverlay: React.FC<SnapOverlayProps> = React.memo(({ snap, scale }) => {
  if (!snap || snap.kind === 'none' || snap.kind === 'grid') return null;

  const px = metersToPx(snap.point.x);
  const py = metersToPx(snap.point.y);
  const color = SNAP_COLORS[snap.kind];
  const inv = 1 / scale;
  const gSize = 6.5;

  const label = snap.label ?? '';
  const badgeW = Math.max(54, label.length * 6.4 + 12);

  return (
    <Group listening={false}>
      {/* Dashed AutoCAD OTRACK / Perpendicular / Extension guide lines */}
      {snap.guides.map((g, idx) => (
        <Line
          key={`snap-guide-${idx}`}
          points={[metersToPx(g.x1), metersToPx(g.y1), metersToPx(g.x2), metersToPx(g.y2)]}
          stroke={
            snap.kind === 'perpendicular'
              ? '#1D4ED8'
              : snap.kind === 'extension'
                ? '#059669'
                : '#0284C7'
          }
          strokeWidth={1.35 * inv}
          dash={[5 * inv, 4 * inv]}
          opacity={0.82}
        />
      ))}

      {/* AutoCAD OSNAP Marker Glyph (screen-space crisp size) */}
      <Group x={px} y={py} scaleX={inv} scaleY={inv}>
        {snap.kind === 'endpoint' && (
          <Rect
            x={-gSize}
            y={-gSize}
            width={gSize * 2}
            height={gSize * 2}
            fill="rgba(5, 150, 105, 0.12)"
            stroke={color}
            strokeWidth={2}
          />
        )}

        {snap.kind === 'midpoint' && (
          <RegularPolygon
            x={0}
            y={0}
            sides={3}
            radius={gSize + 1.5}
            fill="rgba(2, 132, 199, 0.12)"
            stroke={color}
            strokeWidth={2}
          />
        )}

        {snap.kind === 'intersection' && (
          <>
            <Line
              points={[-gSize, -gSize, gSize, gSize]}
              stroke={color}
              strokeWidth={2.2}
              lineCap="round"
            />
            <Line
              points={[-gSize, gSize, gSize, -gSize]}
              stroke={color}
              strokeWidth={2.2}
              lineCap="round"
            />
          </>
        )}

        {snap.kind === 'perpendicular' && (
          <Group rotation={snap.edgeAngleDeg ?? 0}>
            {/* Right-angle perpendicular symbol (⊥) */}
            <Line
              points={[-gSize, 0, gSize, 0]}
              stroke={color}
              strokeWidth={2}
            />
            <Line
              points={[0, 0, 0, -gSize * 1.4]}
              stroke={color}
              strokeWidth={2}
            />
            <Rect
              x={0}
              y={-gSize * 0.75}
              width={gSize * 0.75}
              height={gSize * 0.75}
              stroke={color}
              strokeWidth={1.6}
            />
          </Group>
        )}

        {(snap.kind === 'nearest-wall' || snap.kind === 'nearest-lot') && (
          <Group rotation={45}>
            <Rect
              x={-gSize * 0.85}
              y={-gSize * 0.85}
              width={gSize * 1.7}
              height={gSize * 1.7}
              fill="rgba(15, 118, 110, 0.14)"
              stroke={color}
              strokeWidth={2}
            />
          </Group>
        )}

        {(snap.kind === 'alignment' || snap.kind === 'extension') && (
          <>
            <Line points={[-gSize, 0, gSize, 0]} stroke={color} strokeWidth={1.8} />
            <Line points={[0, -gSize, 0, gSize]} stroke={color} strokeWidth={1.8} />
          </>
        )}

        {/* Compact AutoCAD Snap Mode Tooltip Tag */}
        {label && (
          <Group x={11} y={-22}>
            <Rect
              x={0}
              y={0}
              width={badgeW}
              height={18}
              fill={color}
              cornerRadius={4}
              shadowColor="rgba(15, 23, 42, 0.18)"
              shadowBlur={4}
              shadowOffsetY={1}
            />
            <Text
              x={0}
              y={4}
              width={badgeW}
              align="center"
              text={label}
              fontSize={9.5}
              fontFamily="JetBrains Mono, monospace"
              fontStyle="600"
              fill="#FFFFFF"
            />
          </Group>
        )}
      </Group>
    </Group>
  );
});

SnapOverlay.displayName = 'SnapOverlay';
