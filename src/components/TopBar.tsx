import {
  Compass,
  Download,
  FilePlus2,
  FolderOpen,
  Grid2x2,
  ImageDown,
  Magnet,
  Redo2,
  RotateCw,
  Ruler,
  Undo2,
} from 'lucide-react';
import React, { useRef } from 'react';

interface TopBarProps {
  planName: string;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  isRotateBarOpen: boolean;
  snapToGrid: boolean;
  objectSnap: boolean;
  showDimensions: boolean;
  onPlanNameChange: (name: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleRotateBar: () => void;
  onToggleSnap: () => void;
  onToggleObjectSnap: () => void;
  onToggleDimensions: () => void;
  onNewBlank: () => void;
  onSaveJson: () => void;
  onLoadJsonFile: (file: File) => void;
  onExportPng: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  planName,
  canUndo,
  canRedo,
  hasSelection,
  isRotateBarOpen,
  snapToGrid,
  objectSnap,
  showDimensions,
  onPlanNameChange,
  onUndo,
  onRedo,
  onToggleRotateBar,
  onToggleSnap,
  onToggleObjectSnap,
  onToggleDimensions,
  onNewBlank,
  onSaveJson,
  onLoadJsonFile,
  onExportPng,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onLoadJsonFile(file);
    }
    e.target.value = '';
  };

  return (
    <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-3.5 flex items-center justify-between gap-3 z-20 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      {/* Left: Brand & Editable Plan Title */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shadow-xs">
            <Compass className="w-4 h-4" strokeWidth={2.2} />
          </div>
          <div className="leading-none">
            <h1 className="text-sm font-bold tracking-tight text-slate-900">PlanDraft</h1>
            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
              2D CAD Studio
            </span>
          </div>
        </div>

        <div className="h-6 w-px bg-slate-200 hidden sm:block" />

        <input
          id="plan-name-input"
          type="text"
          value={planName}
          onChange={(e) => onPlanNameChange(e.target.value)}
          aria-label="Floor plan title"
          placeholder="Untitled Floor Plan"
          className="text-sm font-medium text-slate-800 bg-transparent hover:bg-slate-50 focus:bg-white border border-transparent hover:border-slate-200 focus:border-blue-500 rounded-md px-2 py-1 outline-none transition-colors w-40 md:w-52 truncate"
        />
      </div>

      {/* Center: Undo/Redo, Rotate & Canvas Drafting Toggles */}
      <div className="flex items-center gap-1.5">
        <div className="flex items-center bg-slate-50 border border-slate-200/90 rounded-lg p-0.5">
          <button
            id="btn-undo"
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded-md text-slate-700 hover:bg-white hover:text-slate-950 hover:shadow-2xs disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:shadow-none transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            id="btn-redo"
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="p-1.5 rounded-md text-slate-700 hover:bg-white hover:text-slate-950 hover:shadow-2xs disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:shadow-none transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        <button
          id="btn-topbar-rotate"
          type="button"
          onClick={onToggleRotateBar}
          disabled={!hasSelection}
          title={
            hasSelection
              ? 'Rotate selected object(s) by specific angle & quick snap'
              : 'Select an object to rotate'
          }
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            isRotateBarOpen && hasSelection
              ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200'
          }`}
        >
          <RotateCw className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden md:inline">Rotate</span>
        </button>

        <div className="h-5 w-px bg-slate-200 mx-0.5 hidden md:block" />

        <button
          id="btn-toggle-osnap"
          type="button"
          onClick={onToggleObjectSnap}
          title="Toggle Smart Object Snap (Walls, Midpoint, Perpendicular, Alignment) [O]"
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap transition-all cursor-pointer ${
            objectSnap
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 shadow-2xs'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Magnet className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden lg:inline">OSNAP</span>
        </button>

        <button
          id="btn-toggle-snap"
          type="button"
          onClick={onToggleSnap}
          title="Toggle Snap-to-Grid (0.5 m) [G]"
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap transition-all cursor-pointer ${
            snapToGrid
              ? 'bg-blue-50 text-blue-700 border-blue-200 shadow-2xs'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Grid2x2 className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden lg:inline">Grid 0.5m</span>
        </button>

        <button
          id="btn-toggle-dimensions"
          type="button"
          onClick={onToggleDimensions}
          title="Toggle Wall Dimension Labels"
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap transition-all cursor-pointer ${
            showDimensions
              ? 'bg-blue-50 text-blue-700 border-blue-200 shadow-2xs'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Ruler className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden lg:inline">Dimensions</span>
        </button>
      </div>

      {/* Right: File Actions & Export PNG */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          id="btn-new-plan"
          type="button"
          onClick={onNewBlank}
          title="Start a Blank Floor Plan"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <FilePlus2 className="w-3.5 h-3.5 text-slate-500" />
          <span className="hidden xl:inline">New</span>
        </button>

        <input
          ref={fileInputRef}
          id="input-load-json"
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleFileChange}
        />
        <button
          id="btn-load-json"
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Load Floor Plan from JSON"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
          <span className="hidden md:inline">Load JSON</span>
        </button>

        <button
          id="btn-save-json"
          type="button"
          onClick={onSaveJson}
          title="Save Floor Plan as JSON"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-slate-500" />
          <span className="hidden md:inline">Save JSON</span>
        </button>

        <button
          id="btn-export-png"
          type="button"
          onClick={onExportPng}
          title="Export HiDPI Floor Plan Image (.png)"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 active:bg-blue-900 shadow-xs transition-colors cursor-pointer"
        >
          <ImageDown className="w-3.5 h-3.5" />
          <span>Export PNG</span>
        </button>
      </div>
    </header>
  );
};
