import {
  Armchair,
  BedDouble,
  DoorOpen,
  LandPlot,
  MousePointer2,
  PenLine,
  RectangleHorizontal,
  SquareSplitHorizontal,
  Type,
} from 'lucide-react';
import React from 'react';
import type { ToolType } from '../types/floorplan';

interface LeftToolbarProps {
  activeTool: ToolType;
  onSelectTool: (tool: ToolType) => void;
}

interface ToolDef {
  id: ToolType;
  label: string;
  hint: string;
  shortcut: string;
  icon: React.ComponentType<{ className?: string }>;
}

const DRAFTING_TOOLS: ToolDef[] = [
  {
    id: 'select',
    label: 'Select / Move',
    hint: 'Move, resize & edit',
    shortcut: 'V',
    icon: MousePointer2,
  },
  {
    id: 'wall',
    label: 'Draw Wall',
    hint: 'Live length in meters',
    shortcut: 'W',
    icon: PenLine,
  },
  {
    id: 'lot-boundary',
    label: 'Lot Boundary',
    hint: 'Plot property lines & area',
    shortcut: 'L',
    icon: LandPlot,
  },
  {
    id: 'door',
    label: 'Add Door',
    hint: 'Auto-snaps to walls',
    shortcut: 'D',
    icon: DoorOpen,
  },
  {
    id: 'window',
    label: 'Add Window',
    hint: 'Double-glazed opening',
    shortcut: 'N',
    icon: SquareSplitHorizontal,
  },
  {
    id: 'room-label',
    label: 'Room Label',
    hint: 'Title & area callout',
    shortcut: 'T',
    icon: Type,
  },
];

const FURNITURE_TOOLS: ToolDef[] = [
  {
    id: 'furniture-bed',
    label: 'Bed',
    hint: '1.6 × 2.0 m',
    shortcut: '1',
    icon: BedDouble,
  },
  {
    id: 'furniture-table',
    label: 'Table',
    hint: '1.6 × 1.0 m',
    shortcut: '2',
    icon: RectangleHorizontal,
  },
  {
    id: 'furniture-sofa',
    label: 'Sofa',
    hint: '2.2 × 0.95 m',
    shortcut: '3',
    icon: Armchair,
  },
];

export const LeftToolbar: React.FC<LeftToolbarProps> = ({ activeTool, onSelectTool }) => {
  const renderToolButton = (tool: ToolDef) => {
    const Icon = tool.icon;
    const isActive = activeTool === tool.id;
    return (
      <button
        key={tool.id}
        id={`tool-${tool.id}`}
        type="button"
        onClick={() => onSelectTool(tool.id)}
        className={`w-full group flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-all cursor-pointer border ${
          isActive
            ? 'bg-blue-50/90 border-blue-200 text-blue-800 shadow-[0_1px_2px_rgba(29,78,216,0.08)]'
            : 'bg-transparent border-transparent text-slate-700 hover:bg-slate-50 hover:text-slate-950'
        }`}
      >
        <div
          className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 transition-colors ${
            isActive
              ? 'bg-blue-700 text-white'
              : 'bg-slate-100 text-slate-600 group-hover:bg-slate-200/80 group-hover:text-slate-900'
          }`}
        >
          <Icon className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-semibold truncate">{tool.label}</span>
            <kbd
              className={`text-[10px] font-mono px-1.5 py-0.5 rounded border leading-none ${
                isActive
                  ? 'bg-white/90 text-blue-700 border-blue-200'
                  : 'bg-slate-50 text-slate-400 border-slate-200'
              }`}
            >
              {tool.shortcut}
            </kbd>
          </div>
          <p
            className={`text-[10px] truncate mt-0.5 ${
              isActive ? 'text-blue-600/90' : 'text-slate-400'
            }`}
          >
            {tool.hint}
          </p>
        </div>
      </button>
    );
  };

  return (
    <aside
      aria-label="Drafting tools"
      className="w-56 shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between overflow-y-auto z-10"
    >
      <div className="p-3 space-y-5">
        <section>
          <h2 className="px-2 mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Drafting
          </h2>
          <div className="space-y-1">{DRAFTING_TOOLS.map(renderToolButton)}</div>
        </section>

        <div className="border-t border-slate-100" />

        <section>
          <h2 className="px-2 mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Furniture Blocks
          </h2>
          <div className="space-y-1">{FURNITURE_TOOLS.map(renderToolButton)}</div>
        </section>
      </div>

      {/* Footer Drafting Reference */}
      <div className="p-3 border-t border-slate-100 bg-slate-50/70">
        <div className="text-[11px] font-medium text-slate-600 flex items-center justify-between mb-1.5">
          <span>Grid Scale</span>
          <span className="font-mono text-slate-800 font-semibold">1 cell = 0.5 m</span>
        </div>
        <div className="space-y-1 text-[10px] text-slate-500 leading-relaxed">
          <div className="flex justify-between">
            <span>Zoom canvas</span>
            <span className="font-mono text-slate-600">Scroll</span>
          </div>
          <div className="flex justify-between">
            <span>Multi-select</span>
            <span className="font-mono text-slate-600">Drag / Ctrl+Click</span>
          </div>
          <div className="flex justify-between">
            <span>Pan canvas</span>
            <span className="font-mono text-slate-600">Space + Drag</span>
          </div>
          <div className="flex justify-between">
            <span>45°/90° wall lock</span>
            <span className="font-mono text-slate-600">Hold Shift</span>
          </div>
          <div className="flex justify-between">
            <span>Free placement</span>
            <span className="font-mono text-slate-600">Hold Alt</span>
          </div>
        </div>
      </div>
    </aside>
  );
};
