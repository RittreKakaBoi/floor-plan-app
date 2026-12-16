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

      const padding = PIXELS_PER_METER * 2;
      const minX = Math.floor((worldMinX - padding) / GRID_CELL_PX) * GRID_CELL_PX;
      const maxX = Math.ceil((worldMaxX + padding) / GRID_CELL_PX) * GRID_CELL_PX;
      const minY = Math.floor((worldMinY - padding) / GRID_CELL_PX) * GRID_CELL_PX;
      const maxY = Math.ceil((worldMaxY + padding) / GRID_CELL_PX) * GRID_CELL_PX;

      const minorLines: number[][] = [];
      const majorLines: number[][] = [];
      const superLines: number[][] = [];

      // Skip minor 0.5m lines if zoomed very far out to keep rendering ultra-crisp
      const showMinor = scale >= 0.4;

      const startIdxX = Math.round(minX / GRID_CELL_PX);
      const endIdxX = Math.round(maxX / GRID_CELL_PX);
      for (let i = startIdxX; i <= endIdxX; i++) {
        const x = i * GRID_CELL_PX;
        if (i % 10 === 0) {
          superLines.push([x, minY, x, maxY]);
        } else if (i % 2 === 0) {
          majorLines.push([x, minY, x, maxY]);
        } else if (showMinor) {
          minorLines.push([x, minY, x, maxY]);
        }
      }

      const startIdxY = Math.round(minY / GRID_CELL_PX);
      const endIdxY = Math.round(maxY / GRID_CELL_PX);
      for (let j = startIdxY; j <= endIdxY; j++) {
        const y = j * GRID_CELL_PX;
        if (j % 10 === 0) {
          superLines.push([minX, y, maxX, y]);
        } else if (j % 2 === 0) {
          majorLines.push([minX, y, maxX, y]);
        } else if (showMinor) {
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
