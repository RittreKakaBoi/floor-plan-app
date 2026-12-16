import React from 'react';
import { Circle, Group, Line, Rect, RegularPolygon, Text } from 'react-konva';
import {
  formatMeters,
  metersToPx,
  type SnapKind,
  type SnapReferenceDimension,
  type SnapResult,
} from '../../utils/geometry';

interface SnapOverlayProps {
  snap: SnapResult | null;
  extraReferenceDimensions?: SnapReferenceDimension[];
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

const ReferenceDimensionGuide: React.FC<{
  dim: SnapReferenceDimension;
  scale: number;
  accentColor: string;
}> = ({ dim, scale, accentColor }) => {
  const x1 = metersToPx(dim.x1);
  const y1 = metersToPx(dim.y1);
  const x2 = metersToPx(dim.x2);
  const y2 = metersToPx(dim.y2);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const spanPx = Math.hypot(dx, dy);
  const spanScreenPx = spanPx * scale;
  if (spanPx < 1) return null;

  const inv = 1 / scale;
  const rad = Math.atan2(dy, dx);
  const angleDeg = ((rad * 180) / Math.PI + 360) % 360;
  let displayAngle = angleDeg;
  if (displayAngle > 90 && displayAngle < 270) {
    displayAngle = (displayAngle + 180) % 360;
  }

  // Place opposite the permanent WallShape dimension badge so they never collide
  const nx = -Math.sin(rad);
  const ny = Math.cos(rad);
  const sign = ny > 0.01 ? 1 : -1;

  const labelText = formatMeters(dim.lengthMeters);
  const badgeW = Math.max(44, labelText.length * 6.4 + 12);
  const isPrimary = dim.emphasis === 'primary';

  if (dim.style === 'extension') {
    if (spanScreenPx < 24) return null;
    const midX = (x1 + x2) / 2 + nx * sign * 14 * inv;
    const midY = (y1 + y2) / 2 + ny * sign * 14 * inv;
    return (
      <Group listening={false}>
        <Circle
          x={x1}
          y={y1}
          radius={3.2 * inv}
          fill="#FFFFFF"
          stroke={accentColor}
          strokeWidth={1.6 * inv}
        />
        <Group x={midX} y={midY} rotation={displayAngle} scaleX={inv} scaleY={inv}>
          <Rect
            x={-badgeW / 2}
            y={-9}
            width={badgeW}
            height={18}
            fill={isPrimary ? accentColor : 'rgba(255, 255, 255, 0.96)'}
            stroke={accentColor}
            strokeWidth={1}
            cornerRadius={4}
            shadowColor="rgba(15, 23, 42, 0.14)"
            shadowBlur={4}
            shadowOffsetY={1}
          />
          <Text
            x={-badgeW / 2}
            y={-5}
            width={badgeW}
            align="center"
            text={labelText}
            fontSize={9.5}
            fontFamily="JetBrains Mono, monospace"
            fontStyle="700"
            fill={isPrimary ? '#FFFFFF' : accentColor}
          />
        </Group>
      </Group>
    );
  }

  // 'along-wall' offset architectural witness line + ticks + badge
  const offset = 28 * inv;
  const ox = nx * sign * offset;
  const oy = ny * sign * offset;
  const ax = x1 + ox;
  const ay = y1 + oy;
  const bx = x2 + ox;
  const by = y2 + oy;

  const lineColor = isPrimary ? '#0F766E' : '#64748B';
  const tickHalf = 4 * inv;
  const tx = nx * sign * tickHalf;
  const ty = ny * sign * tickHalf;
  const showLabel = isPrimary ? spanScreenPx >= 20 : spanScreenPx >= 42;

  return (
    <Group listening={false}>
      {/* Witness extension lines from wall endpoints/point out to the dimension line */}
      <Line
        points={[x1 + nx * sign * 7 * inv, y1 + ny * sign * 7 * inv, ax + tx, ay + ty]}
        stroke={lineColor}
        strokeWidth={1 * inv}
        opacity={0.55}
      />
      <Line
        points={[x2 + nx * sign * 7 * inv, y2 + ny * sign * 7 * inv, bx + tx, by + ty]}
        stroke={lineColor}
        strokeWidth={1 * inv}
        opacity={0.55}
      />

      {/* Offset dimension span line */}
      <Line
        points={[ax, ay, bx, by]}
        stroke={lineColor}
        strokeWidth={(isPrimary ? 1.45 : 1.1) * inv}
        dash={isPrimary ? [5 * inv, 3 * inv] : [3 * inv, 3 * inv]}
        opacity={isPrimary ? 0.9 : 0.7}
      />

      {/* Crisp endpoint dots on the dimension line */}
      <Circle x={ax} y={ay} radius={2.3 * inv} fill={lineColor} opacity={isPrimary ? 0.95 : 0.7} />
      <Circle x={bx} y={by} radius={2.3 * inv} fill={lineColor} opacity={isPrimary ? 0.95 : 0.7} />

      {/* Upright measurement pill */}
      {showLabel && (
        <Group
          x={(ax + bx) / 2}
          y={(ay + by) / 2}
          rotation={displayAngle}
          scaleX={inv}
          scaleY={inv}
        >
          <Rect
            x={-badgeW / 2}
            y={-9}
            width={badgeW}
            height={18}
            fill={isPrimary ? '#0F766E' : 'rgba(255, 255, 255, 0.96)'}
            stroke={isPrimary ? '#0F766E' : '#CBD5E1'}
            strokeWidth={1}
            cornerRadius={4}
            shadowColor="rgba(15, 23, 42, 0.14)"
            shadowBlur={4}
            shadowOffsetY={1}
          />
          <Text
            x={-badgeW / 2}
            y={-5}
            width={badgeW}
            align="center"
            text={labelText}
            fontSize={9.5}
            fontFamily="JetBrains Mono, monospace"
            fontStyle={isPrimary ? '700' : '600'}
            fill={isPrimary ? '#FFFFFF' : '#475569'}
          />
        </Group>
      )}
    </Group>
  );
};

export const SnapOverlay: React.FC<SnapOverlayProps> = React.memo(
  ({ snap, extraReferenceDimensions, scale }) => {
    const hasSnapGlyph = Boolean(snap && snap.kind !== 'none' && snap.kind !== 'grid');
    const snapRefDims = snap?.referenceDimensions ?? [];
    const extraDims = extraReferenceDimensions ?? [];

    if (!hasSnapGlyph && snapRefDims.length === 0 && extraDims.length === 0) {
      return null;
    }

    const inv = 1 / scale;
    const gSize = 6.5;
    const color = snap ? SNAP_COLORS[snap.kind] : '#0F766E';
    const guideAccent =
      snap?.kind === 'perpendicular'
        ? '#1D4ED8'
        : snap?.kind === 'extension'
          ? '#059669'
          : '#0284C7';

    return (
      <Group listening={false}>
        {/* Dashed AutoCAD OTRACK / Perpendicular / Extension guide lines */}
        {hasSnapGlyph &&
          snap!.guides.map((g, idx) => (
            <Line
              key={`snap-guide-${idx}`}
              points={[metersToPx(g.x1), metersToPx(g.y1), metersToPx(g.x2), metersToPx(g.y2)]}
              stroke={guideAccent}
              strokeWidth={1.35 * inv}
              dash={[5 * inv, 4 * inv]}
              opacity={0.82}
            />
          ))}

        {/* Reference distance guides from the start wall (e.g. while dragging away from a host wall) */}
        {extraDims.map((dim, idx) => (
          <ReferenceDimensionGuide
            key={`extra-ref-${idx}`}
            dim={dim}
            scale={scale}
            accentColor="#0F766E"
          />
        ))}

        {/* Live measurement guides from the ends of the previous/host wall */}
        {snapRefDims.map((dim, idx) => (
          <ReferenceDimensionGuide
            key={`snap-ref-${idx}`}
            dim={dim}
            scale={scale}
            accentColor={dim.style === 'extension' ? guideAccent : color}
          />
        ))}

        {/* AutoCAD OSNAP Marker Glyph (screen-space crisp size) */}
        {hasSnapGlyph && snap && (
          <Group
            x={metersToPx(snap.point.x)}
            y={metersToPx(snap.point.y)}
            scaleX={inv}
            scaleY={inv}
          >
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
                <Line points={[-gSize, 0, gSize, 0]} stroke={color} strokeWidth={2} />
                <Line points={[0, 0, 0, -gSize * 1.4]} stroke={color} strokeWidth={2} />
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
            {snap.label && (() => {
              const badgeW = Math.max(54, snap.label.length * 6.4 + 12);
              return (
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
                    text={snap.label}
                    fontSize={9.5}
                    fontFamily="JetBrains Mono, monospace"
                    fontStyle="600"
                    fill="#FFFFFF"
                  />
                </Group>
              );
            })()}
          </Group>
        )}
      </Group>
    );
  }
);

SnapOverlay.displayName = 'SnapOverlay';
