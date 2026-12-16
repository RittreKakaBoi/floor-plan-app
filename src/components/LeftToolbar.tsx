import {
  Armchair,
  BedDouble,
  Compass,
  CookingPot,
  DoorOpen,
  Flame,
  LandPlot,
  MousePointer2,
  PenLine,
  RectangleHorizontal,
  Refrigerator,
  SquareSplitHorizontal,
  Type,
  UtensilsCrossed,
  Wand2,
} from 'lucide-react';
import React, { useState } from 'react';
import type { GeneratedBlockSpec, ToolType } from '../types/floorplan';

interface LeftToolbarProps {
  activeTool: ToolType;
  pendingGeneratedBlock: GeneratedBlockSpec | null;
  onSelectTool: (tool: ToolType) => void;
  onOpenBearingPlotter: () => void;
  onGenerateBlock: (prompt: string) => void;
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

const KITCHEN_TOOLS: ToolDef[] = [
  {
    id: 'furniture-counter',
    label: 'Counter',
    hint: '1.8 × 0.65 m',
    shortcut: '4',
    icon: UtensilsCrossed,
  },
  {
    id: 'furniture-sink',
    label: 'Kitchen Sink',
    hint: '1.0 × 0.6 m',
    shortcut: '5',
    icon: CookingPot,
  },
  {
    id: 'furniture-stove',
    label: 'Range / Stove',
    hint: '0.75 × 0.65 m',
    shortcut: '6',
    icon: Flame,
  },
  {
    id: 'furniture-fridge',
    label: 'Refrigerator',
    hint: '0.8 × 0.75 m',
    shortcut: '7',
    icon: Refrigerator,
  },
];

const QUICK_PROMPTS = [
  { label: 'Island', prompt: 'Kitchen island with 3 stools 2.1x1.0m' },
  { label: 'L-Kitchen', prompt: 'L-shaped kitchen counter 2.4x2.0m' },
  { label: '6-Seat', prompt: '6-seat dining table' },
  { label: 'Toilet', prompt: 'Toilet' },
];

export const LeftToolbar: React.FC<LeftToolbarProps> = ({
  activeTool,
  pendingGeneratedBlock,
  onSelectTool,
  onOpenBearingPlotter,
  onGenerateBlock,
}) => {
  const [promptInput, setPromptInput] = useState('');

  const handleSubmitPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = promptInput.trim();
    if (!trimmed) return;
    onGenerateBlock(trimmed);
  };

  const renderToolButton = (tool: ToolDef) => {
    const Icon = tool.icon;
    const isActive = activeTool === tool.id;
    return (
      <React.Fragment key={tool.id}>
        <button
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

        {tool.id === 'lot-boundary' && (
          <button
            id="btn-open-bearing-plotter"
            type="button"
            onClick={onOpenBearingPlotter}
            className="w-full group flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-all cursor-pointer border border-teal-200/90 bg-teal-50/60 hover:bg-teal-50 hover:border-teal-300 text-teal-900"
          >
            <div className="w-8 h-8 rounded-md flex items-center justify-center shrink-0 bg-teal-700 text-white shadow-xs">
              <Compass className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold truncate">Lot Bearings</span>
                <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-white text-teal-700 border border-teal-200 leading-none">
                  TCT
                </span>
              </div>
              <p className="text-[10px] truncate mt-0.5 text-teal-700/80">
                Paste or type PH bearings
              </p>
            </div>
          </button>
        )}
      </React.Fragment>
    );
  };

  return (
    <aside
      aria-label="Drafting tools"
      className="w-56 shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between overflow-y-auto z-10"
    >
      <div className="p-3 space-y-4">
        <section>
          <h2 className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Drafting
          </h2>
          <div className="space-y-1">{DRAFTING_TOOLS.map(renderToolButton)}</div>
        </section>

        <div className="border-t border-slate-100" />

        {/* Prompt-to-CAD Model Generator Box */}
        <section>
          <div className="px-1 mb-1.5 flex items-center justify-between">
            <h2 className="text-[10px] font-bold uppercase tracking-widest text-slate-500 flex items-center gap-1">
              <Wand2 className="w-3 h-3 text-blue-700" />
              <span>Generate Block</span>
            </h2>
            <span className="text-[9px] font-mono text-slate-400">2D CAD</span>
          </div>

          <form
            onSubmit={handleSubmitPrompt}
            className="rounded-lg border border-slate-200 bg-slate-50/80 p-2 space-y-1.5"
          >
            <input
              id="model-generator-input"
              type="text"
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              placeholder="e.g. L-kitchen 2.4x2m, toilet"
              className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
            />
            <button
              id="btn-generate-model"
              type="submit"
              disabled={!promptInput.trim()}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-[11px] font-semibold bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <Wand2 className="w-3 h-3" />
              <span>Generate &amp; Place</span>
            </button>

            <div className="flex flex-wrap gap-1 pt-0.5">
              {QUICK_PROMPTS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => {
                    setPromptInput(chip.prompt);
                    onGenerateBlock(chip.prompt);
                  }}
                  className="text-[9.5px] font-medium px-1.5 py-0.5 rounded border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 text-slate-600 cursor-pointer transition-colors"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </form>

          {activeTool === 'furniture-custom' && pendingGeneratedBlock && (
            <div
              id="pending-generated-block-badge"
              className="mt-1.5 rounded-md border border-blue-200 bg-blue-50/90 px-2 py-1.5 text-[10px] text-blue-800"
            >
              <div className="font-semibold truncate">Ready: {pendingGeneratedBlock.label}</div>
              <div className="font-mono text-blue-600">
                {pendingGeneratedBlock.width.toFixed(2)} × {pendingGeneratedBlock.height.toFixed(2)} m · Click canvas
              </div>
            </div>
          )}
        </section>

        <div className="border-t border-slate-100" />

        <section>
          <h2 className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Kitchen
          </h2>
          <div className="space-y-1">{KITCHEN_TOOLS.map(renderToolButton)}</div>
        </section>

        <div className="border-t border-slate-100" />

        <section>
          <h2 className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Living &amp; Bedroom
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
