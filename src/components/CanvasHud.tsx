import { Maximize2, Minus, Plus } from 'lucide-react';
import React from 'react';
import type { Point2D, ToolType } from '../types/floorplan';
import { PIXELS_PER_METER } from '../utils/geometry';

interface CanvasHudProps {
  scale: number;
  activeTool: ToolType;
  cursorMeters: Point2D | null;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFitToView: () => void;
}

const TOOL_HINTS: Record<ToolType, string> = {
  select: 'Click to select · Drag empty space to pan · Drag handles to resize',
  wall: 'Click to start wall · Click again to place & chain · Esc or Right-Click to finish',
  'lot-boundary':
    'Click corners to plot lot · Click P1, Double-Click, or Enter to close · Backspace undoes corner',
  door: 'Hover near a wall to snap & align · Click to place swing door',
  window: 'Hover near a wall to snap & align · Click to place window',
  'room-label': 'Click anywhere on the plan to place a room label',
  'furniture-bed': 'Click to place a resizable Bed block',
  'furniture-table': 'Click to place a resizable Table block',
  'furniture-sofa': 'Click to place a resizable Sofa block',
};

export const CanvasHud: React.FC<CanvasHudProps> = ({
  scale,
  activeTool,
  cursorMeters,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFitToView,
}) => {
  // Choose a clean dynamic metric bar length between ~55px and ~130px on screen
  const candidateMeters = [0.5, 1, 2, 5, 10];
  let barMeters = 1;
  for (const m of candidateMeters) {
    const px = m * PIXELS_PER_METER * scale;
    if (px >= 50 && px <= 140) {
      barMeters = m;
      break;
    }
    if (px < 50) {
      barMeters = m;
    }
  }
  const barWidthPx = Math.max(36, Math.min(150, barMeters * PIXELS_PER_METER * scale));

  return (
    <>
      {/* Bottom-left: Zoom Controls & Graphic Metric Scale Bar */}
      <div className="pointer-events-none absolute bottom-4 left-4 flex items-end gap-2.5 z-10">
        <div className="pointer-events-auto flex items-center bg-white/95 backdrop-blur-xs border border-slate-200/90 rounded-lg shadow-sm p-1 gap-0.5">
          <button
            id="btn-zoom-out"
            type="button"
            onClick={onZoomOut}
            title="Zoom Out"
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            id="btn-zoom-reset"
            type="button"
            onClick={onResetZoom}
            title="Reset Zoom to 100%"
            className="px-2 py-1 rounded-md text-[11px] font-mono font-semibold tabular-nums text-slate-700 hover:bg-slate-100 min-w-[52px] text-center transition-colors cursor-pointer"
          >
            {Math.round(scale * 100)}%
          </button>
          <button
            id="btn-zoom-in"
            type="button"
            onClick={onZoomIn}
            title="Zoom In"
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <div className="h-4 w-px bg-slate-200 mx-0.5" />
          <button
            id="btn-fit-view"
            type="button"
            onClick={onFitToView}
            title="Fit Plan to View"
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Dynamic Graphic Scale Bar */}
        <div className="hidden sm:flex flex-col items-start bg-white/90 backdrop-blur-xs border border-slate-200/80 rounded-lg px-2.5 py-1.5 shadow-2xs">
          <div className="flex items-center justify-between w-full text-[10px] font-mono tabular-nums text-slate-500 leading-none mb-1">
            <span>0</span>
            <span className="font-semibold text-slate-700">{barMeters} m</span>
          </div>
          <div
            className="h-1.5 border-x border-b border-slate-700 relative"
            style={{ width: `${barWidthPx}px` }}
          >
            <div className="absolute left-0 bottom-0 h-full w-1/2 bg-slate-700" />
          </div>
        </div>
      </div>

      {/* Bottom-center / right: Contextual Tool Hint & Live Cursor Coordinates */}
      <div className="pointer-events-none absolute bottom-4 right-4 flex items-center gap-2 z-10 max-w-[calc(100%-260px)]">
        <div className="hidden xl:flex items-center bg-white/92 backdrop-blur-xs border border-slate-200/80 rounded-lg px-3 py-1.5 text-[11px] text-slate-600 shadow-2xs truncate">
          {TOOL_HINTS[activeTool]}
        </div>
        {cursorMeters && (
          <div className="bg-slate-900/90 text-white rounded-lg px-2.5 py-1.5 text-[11px] font-mono tabular-nums shadow-sm shrink-0">
            X: {cursorMeters.x.toFixed(2)}m · Y: {cursorMeters.y.toFixed(2)}m
          </div>
        )}
      </div>
    </>
  );
};
