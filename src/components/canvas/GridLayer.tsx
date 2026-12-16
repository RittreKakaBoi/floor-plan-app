import React, { useMemo } from 'react';
import { Layer, Line, Rect } from 'react-konva';
import { GRID_CELL_PX, PIXELS_PER_METER } from '../../utils/geometry';

interface GridLayerProps {
  stageX: number;
  stageY: number;
  scale: number;
  viewportWidth: number;
  viewportHeight: number;
  canvasBg: string;
}

export const GridLayer: React.FC<GridLayerProps> = React.memo(
  ({ stageX, stageY, scale, viewportWidth, viewportHeight, canvasBg }) => {
    const gridData = useMemo(() => {
      if (viewportWidth <= 0 || viewportHeight <= 0) {
        return {
          bgRect: { x: 0, y: 0, width: 0, height: 0 },
          minorLines: [] as number[][],
          majorLines: [] as number[][],
          superLines: [] as number[][],
        };
      }

      const worldMinX = -stageX / scale;
      const worldMinY = -stageY / scale;
      const worldMaxX = (viewportWidth - stageX) / scale;
      const worldMaxY = (viewportHeight - stageY) / scale;

      // Adapt grid spacing dynamically when zoomed far out for large multi-hectare lots
      let stepPx = GRID_CELL_PX; // 0.5 m
      let majorEvery = 2; // 1.0 m
      let superEvery = 10; // 5.0 m

      if (scale < 0.08) {
        stepPx = PIXELS_PER_METER * 10; // 10 m
        majorEvery = 2; // 20 m
        superEvery = 5; // 50 m
      } else if (scale < 0.2) {
        stepPx = PIXELS_PER_METER * 5; // 5 m
        majorEvery = 2; // 10 m
        superEvery = 5; // 25 m
      } else if (scale < 0.42) {
        stepPx = PIXELS_PER_METER * 1; // 1 m
        majorEvery = 5; // 5 m
        superEvery = 10; // 10 m
      }

      const padding = stepPx * 2;
      const minX = Math.floor((worldMinX - padding) / stepPx) * stepPx;
      const maxX = Math.ceil((worldMaxX + padding) / stepPx) * stepPx;
      const minY = Math.floor((worldMinY - padding) / stepPx) * stepPx;
      const maxY = Math.ceil((worldMaxY + padding) / stepPx) * stepPx;

      const minorLines: number[][] = [];
      const majorLines: number[][] = [];
      const superLines: number[][] = [];

      const startIdxX = Math.round(minX / stepPx);
      const endIdxX = Math.round(maxX / stepPx);
      for (let i = startIdxX; i <= endIdxX; i++) {
        const x = i * stepPx;
        if (i % superEvery === 0) {
          superLines.push([x, minY, x, maxY]);
        } else if (i % majorEvery === 0) {
          majorLines.push([x, minY, x, maxY]);
        } else {
          minorLines.push([x, minY, x, maxY]);
        }
      }

      const startIdxY = Math.round(minY / stepPx);
      const endIdxY = Math.round(maxY / stepPx);
      for (let j = startIdxY; j <= endIdxY; j++) {
        const y = j * stepPx;
        if (j % superEvery === 0) {
          superLines.push([minX, y, maxX, y]);
        } else if (j % majorEvery === 0) {
          majorLines.push([minX, y, maxX, y]);
        } else {
          minorLines.push([minX, y, maxX, y]);
        }
      }

      return {
        bgRect: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
        minorLines,
        majorLines,
        superLines,
      };
    }, [stageX, stageY, scale, viewportWidth, viewportHeight]);

    const minorStrokeWidth = 0.75 / scale;
    const majorStrokeWidth = 1 / scale;
    const superStrokeWidth = 1.25 / scale;

    return (
      <Layer listening={false} name="grid-layer">
        <Rect
          x={gridData.bgRect.x}
          y={gridData.bgRect.y}
          width={gridData.bgRect.width}
          height={gridData.bgRect.height}
          fill={canvasBg}
        />
        {gridData.minorLines.map((pts, idx) => (
          <Line
            key={`mn-${idx}`}
            points={pts}
            stroke="#EAEEF4"
            strokeWidth={minorStrokeWidth}
          />
        ))}
        {gridData.majorLines.map((pts, idx) => (
          <Line
            key={`mj-${idx}`}
            points={pts}
            stroke="#D6DFEB"
            strokeWidth={majorStrokeWidth}
          />
        ))}
        {gridData.superLines.map((pts, idx) => (
          <Line
            key={`sp-${idx}`}
            points={pts}
            stroke="#BCC8DA"
            strokeWidth={superStrokeWidth}
          />
        ))}
        {/* Subtle origin crosshair at (0, 0) */}
        <Line
          points={[-14 / scale, 0, 14 / scale, 0]}
          stroke="#64748B"
          strokeWidth={1.5 / scale}
        />
        <Line
          points={[0, -14 / scale, 0, 14 / scale]}
          stroke="#64748B"
          strokeWidth={1.5 / scale}
        />
      </Layer>
    );
  }
);

GridLayer.displayName = 'GridLayer';
