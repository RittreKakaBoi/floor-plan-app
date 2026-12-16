import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Compass,
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  Layers,
  Plus,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import {
  FURNITURE_DEFAULTS,
  type DoorItem,
  type FloorPlanItem,
  type FurnitureItem,
  type LotBoundaryItem,
  type RoomLabelItem,
  type WallItem,
  type WindowItem,
} from '../types/floorplan';
import { formatQuadrantBearing } from '../utils/bearings';
import {
  computePolygonArea,
  computePolygonPerimeter,
  formatArea,
  formatMeters,
  getWallAngleDeg,
  getWallLength,
  normalizeAngle,
  roundToPrecision,
  snapAngleToStep,
  updatePolygonEdgeLength,
  updateWallByLengthAndAngle,
} from '../utils/geometry';

interface RightPropertiesPanelProps {
  items: FloorPlanItem[];
  selectedItems: FloorPlanItem[];
  snapToGrid: boolean;
  objectSnap: boolean;
  showDimensions: boolean;
  labelInputRef: React.RefObject<HTMLInputElement | null>;
  onSelectItems: (ids: string[]) => void;
  onUpdateItem: (id: string, updater: (item: FloorPlanItem) => FloorPlanItem) => void;
  onDeleteItems: (ids: string[]) => void;
  onDuplicateItems: (ids: string[]) => void;
  onRotateItems: (ids: string[], deltaDeg: number) => void;
  onTranslateItems: (ids: string[], dx: number, dy: number) => void;
  onToggleSnap: () => void;
  onToggleObjectSnap: () => void;
  onToggleDimensions: () => void;
  onLoadSample: () => void;
  onClearPlan: () => void;
  onOpenBearingPlotter: (editingLot?: LotBoundaryItem | null) => void;
}

interface NumberFieldProps {
  id: string;
  label: string;
  value: number;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  onChange: (val: number) => void;
}

const NumberField: React.FC<NumberFieldProps> = ({
  id,
  label,
  value,
  unit = 'm',
  min,
  max,
  step = 0.1,
  onChange,
}) => (
  <div className="flex flex-col gap-1">
    <label htmlFor={id} className="text-[11px] font-medium text-slate-500">
      {label}
    </label>
    <div className="relative flex items-center">
      <input
        id={id}
        type="number"
        value={Number.isFinite(value) ? roundToPrecision(value, 2) : 0}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const parsed = parseFloat(e.target.value);
          if (Number.isFinite(parsed)) {
            onChange(parsed);
          }
        }}
        className="w-full rounded-md border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 pl-2.5 pr-7 py-1.5 text-xs font-mono tabular-nums text-slate-900 outline-none transition-all"
      />
      {unit && (
        <span className="absolute right-2.5 text-[10px] font-mono text-slate-400 pointer-events-none">
          {unit}
        </span>
      )}
    </div>
  </div>
);

function getItemTitle(item: FloorPlanItem): string {
  switch (item.type) {
    case 'wall':
      return 'Structural Wall';
    case 'lot-boundary':
      return item.label || 'Lot Boundary';
    case 'door':
      return 'Swing Door';
    case 'window':
      return 'Window Opening';
    case 'room-label':
      return item.text || 'Room Label';
    case 'furniture':
      return item.label || `${item.kind.charAt(0).toUpperCase() + item.kind.slice(1)} Block`;
  }
}

export const RightPropertiesPanel: React.FC<RightPropertiesPanelProps> = ({
  items,
  selectedItems,
  snapToGrid,
  objectSnap,
  showDimensions,
  labelInputRef,
  onSelectItems,
  onUpdateItem,
  onDeleteItems,
  onDuplicateItems,
  onRotateItems,
  onTranslateItems,
  onToggleSnap,
  onToggleObjectSnap,
  onToggleDimensions,
  onLoadSample,
  onClearPlan,
  onOpenBearingPlotter,
}) => {
  const [nextCornerDist, setNextCornerDist] = useState(5);
  const [nextCornerAngle, setNextCornerAngle] = useState(0);
  const [moveOffsetX, setMoveOffsetX] = useState(0);
  const [moveOffsetY, setMoveOffsetY] = useState(0);
  const [customRotateDeg, setCustomRotateDeg] = useState(45);

  const selectedItem = selectedItems.length === 1 ? selectedItems[0] : null;
  const selectedIds = selectedItems.map((i) => i.id);

  const renderCustomAngleRotateRow = (targetIds: string[], inputId: string) => (
    <div className="flex items-center gap-1 pt-1">
      <div className="relative flex-1 flex items-center">
        <input
          id={inputId}
          type="number"
          step="any"
          value={Number.isFinite(customRotateDeg) ? customRotateDeg : 0}
          onChange={(e) => {
            const parsed = parseFloat(e.target.value);
            if (Number.isFinite(parsed)) setCustomRotateDeg(parsed);
          }}
          aria-label="Rotate by specific angle in degrees"
          className="w-full rounded-md border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 pl-2 pr-5 py-1 text-xs font-mono tabular-nums text-slate-900 outline-none"
        />
        <span className="absolute right-2 text-[10px] font-mono text-slate-400 pointer-events-none">
          °
        </span>
      </div>
      <button
        type="button"
        title="Rotate Counter-Clockwise by angle"
        disabled={!Number.isFinite(customRotateDeg) || customRotateDeg === 0}
        onClick={() => onRotateItems(targetIds, -Math.abs(customRotateDeg))}
        className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-mono font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
      >
        −
      </button>
      <button
        type="button"
        title="Rotate Clockwise by angle"
        disabled={!Number.isFinite(customRotateDeg) || customRotateDeg === 0}
        onClick={() => onRotateItems(targetIds, Math.abs(customRotateDeg))}
        className="px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-[11px] font-semibold text-white disabled:opacity-40 cursor-pointer"
      >
        Rotate
      </button>
    </div>
  );

  // Multi-Selection Group Inspector
  if (selectedItems.length > 1) {
    const countsByType = selectedItems.reduce<Record<string, number>>((acc, item) => {
      acc[item.type] = (acc[item.type] ?? 0) + 1;
      return acc;
    }, {});

    return (
      <aside
        id="right-properties-panel"
        aria-label="Multi-selection properties"
        className="w-72 shrink-0 bg-white border-l border-slate-200 flex flex-col z-10 overflow-hidden"
      >
        {/* Multi-Selection Header */}
        <div className="p-3.5 border-b border-slate-200 bg-blue-50/60 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-blue-700 bg-white border border-blue-200 px-1.5 py-0.5 rounded">
              Multi-Select
            </span>
            <h2
              id="multi-select-count"
              className="text-sm font-semibold text-slate-900 truncate mt-1"
            >
              {selectedItems.length} Objects Selected
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              id="btn-prop-rotate-ccw"
              type="button"
              title="Rotate Group -90°"
              onClick={() => onRotateItems(selectedIds, -90)}
              className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-slate-950 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              id="btn-prop-rotate-cw"
              type="button"
              title="Rotate Group +90° (R)"
              onClick={() => onRotateItems(selectedIds, 90)}
              className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-slate-950 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
            <button
              id="btn-prop-duplicate"
              type="button"
              title="Duplicate Selected Objects (Ctrl+D)"
              onClick={() => onDuplicateItems(selectedIds)}
              className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-slate-950 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* Type Breakdown Chips */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Selection Summary
              </h3>
              <button
                id="btn-clear-selection"
                type="button"
                onClick={() => onSelectItems([])}
                className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(countsByType).map(([type, count]) => (
                <span
                  key={type}
                  className="text-[11px] font-mono bg-slate-100 text-slate-700 border border-slate-200 rounded-md px-2 py-0.5"
                >
                  {count} {type}
                </span>
              ))}
            </div>
          </section>

          {/* Group Nudge & Offset */}
          <section className="space-y-2.5 pt-3 border-t border-slate-100">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Move Group (0.5 m Nudge)
            </h3>
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                title="Move Left 0.5m"
                onClick={() => onTranslateItems(selectedIds, -0.5, 0)}
                className="flex items-center justify-center py-1.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Move Up 0.5m"
                onClick={() => onTranslateItems(selectedIds, 0, -0.5)}
                className="flex items-center justify-center py-1.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Move Down 0.5m"
                onClick={() => onTranslateItems(selectedIds, 0, 0.5)}
                className="flex items-center justify-center py-1.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Move Right 0.5m"
                onClick={() => onTranslateItems(selectedIds, 0.5, 0)}
                className="flex items-center justify-center py-1.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <NumberField
                id="prop-group-dx"
                label="Offset X"
                value={moveOffsetX}
                step={0.5}
                onChange={setMoveOffsetX}
              />
              <NumberField
                id="prop-group-dy"
                label="Offset Y"
                value={moveOffsetY}
                step={0.5}
                onChange={setMoveOffsetY}
              />
            </div>
            <button
              id="btn-group-apply-move"
              type="button"
              disabled={moveOffsetX === 0 && moveOffsetY === 0}
              onClick={() => {
                onTranslateItems(selectedIds, moveOffsetX, moveOffsetY);
                setMoveOffsetX(0);
                setMoveOffsetY(0);
              }}
              className="w-full py-1.5 px-2.5 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-medium text-blue-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
            >
              Apply Offset
            </button>
          </section>

          {/* Rotate Group */}
          <section className="space-y-2 pt-3 border-t border-slate-100">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Rotate Group Around Center
            </h3>
            <div className="grid grid-cols-3 gap-1">
              {[-90, -45, -15, 15, 45, 90].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => onRotateItems(selectedIds, delta)}
                  className="py-1 rounded text-[11px] font-mono font-medium border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 text-slate-700 cursor-pointer transition-colors"
                >
                  {delta > 0 ? `+${delta}°` : `${delta}°`}
                </button>
              ))}
            </div>
            {renderCustomAngleRotateRow(selectedIds, 'prop-group-rotate-angle')}
          </section>

          {/* Selected Objects List */}
          <section className="space-y-1.5 pt-3 border-t border-slate-100">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Selected Objects
            </h3>
            <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
              {selectedItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-slate-50/70 px-2 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => onSelectItems([item.id])}
                    title="Focus only this object"
                    className="text-left min-w-0 flex-1 cursor-pointer group"
                  >
                    <div className="text-xs font-medium text-slate-800 group-hover:text-blue-700 truncate">
                      {getItemTitle(item)}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 uppercase">
                      {item.type}
                    </div>
                  </button>
                  <button
                    type="button"
                    title="Remove from selection"
                    onClick={() =>
                      onSelectItems(selectedIds.filter((id) => id !== item.id))
                    }
                    className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Delete All Selected */}
        <div className="p-3.5 border-t border-slate-200 bg-slate-50/60">
          <button
            id="btn-delete-selected"
            type="button"
            onClick={() => onDeleteItems(selectedIds)}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete {selectedItems.length} Objects</span>
            <kbd className="text-[10px] font-mono bg-white/80 text-red-600 px-1.5 py-0.5 rounded border border-red-200">
              Del
            </kbd>
          </button>
        </div>
      </aside>
    );
  }

  // Overview metrics when nothing is selected
  if (!selectedItem) {
    const walls = items.filter((i): i is WallItem => i.type === 'wall');
    const lots = items.filter((i): i is LotBoundaryItem => i.type === 'lot-boundary');
    const totalWallMeters = walls.reduce((acc, w) => acc + getWallLength(w), 0);
    const totalLotArea = lots.reduce((acc, l) => acc + computePolygonArea(l.points), 0);
    const openingsCount = items.filter((i) => i.type === 'door' || i.type === 'window').length;
    const furnitureCount = items.filter((i) => i.type === 'furniture').length;
    const labelsCount = items.filter((i) => i.type === 'room-label').length;

    return (
      <aside
        aria-label="Plan overview and properties"
        className="w-72 shrink-0 bg-white border-l border-slate-200 flex flex-col overflow-y-auto z-10"
      >
        <div className="p-4 border-b border-slate-100">
          <div className="flex items-center gap-2 text-slate-900">
            <Layers className="w-4 h-4 text-blue-700" />
            <h2 className="text-xs font-bold uppercase tracking-wider">Plan Inspector</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
            Click any wall, lot boundary, door, window, room label, or furniture block to edit its
            exact dimensions and rotation.
          </p>
        </div>

        <div className="p-4 space-y-5 flex-1">
          <section>
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2.5">
              Plan Summary
            </h3>
            {lots.length > 0 && (
              <div className="mb-2 rounded-lg border border-teal-200/90 bg-teal-50/70 p-2.5 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-700">
                    Lot Area
                  </div>
                  <div className="text-sm font-bold font-mono tabular-nums text-teal-950 mt-0.5">
                    {formatArea(totalLotArea)}
                  </div>
                </div>
                <div className="text-[10px] font-mono text-teal-700">
                  {lots.length} {lots.length === 1 ? 'parcel' : 'parcels'}
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5">
                <div className="text-[10px] font-medium text-slate-500">Total Walls</div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {formatMeters(totalWallMeters)}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">{walls.length} segments</div>
              </div>
              <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5">
                <div className="text-[10px] font-medium text-slate-500">Openings</div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {openingsCount}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">doors & windows</div>
              </div>
              <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5">
                <div className="text-[10px] font-medium text-slate-500">Furniture</div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {furnitureCount}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">blocks placed</div>
              </div>
              <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5">
                <div className="text-[10px] font-medium text-slate-500">Room Labels</div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {labelsCount}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">annotations</div>
              </div>
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
              Drafting Preferences
            </h3>
            <label className="flex items-center justify-between rounded-lg border border-emerald-200/80 bg-emerald-50/40 px-3 py-2 cursor-pointer hover:bg-emerald-50/80 transition-colors">
              <div>
                <div className="text-xs font-medium text-slate-800">Smart Snap (OSNAP)</div>
                <div className="text-[10px] text-slate-500">
                  Walls, midpoints, 90° & guides
                </div>
              </div>
              <input
                type="checkbox"
                checked={objectSnap}
                onChange={onToggleObjectSnap}
                className="h-4 w-4 accent-emerald-700 rounded cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between rounded-lg border border-slate-200/80 px-3 py-2 cursor-pointer hover:bg-slate-50 transition-colors">
              <div>
                <div className="text-xs font-medium text-slate-800">Snap to Grid</div>
                <div className="text-[10px] text-slate-400">0.50 m grid cells</div>
              </div>
              <input
                type="checkbox"
                checked={snapToGrid}
                onChange={onToggleSnap}
                className="h-4 w-4 accent-blue-700 rounded cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between rounded-lg border border-slate-200/80 px-3 py-2 cursor-pointer hover:bg-slate-50 transition-colors">
              <div>
                <div className="text-xs font-medium text-slate-800">Wall Dimensions</div>
                <div className="text-[10px] text-slate-400">Show lengths in meters</div>
              </div>
              <input
                type="checkbox"
                checked={showDimensions}
                onChange={onToggleDimensions}
                className="h-4 w-4 accent-blue-700 rounded cursor-pointer"
              />
            </label>
          </section>

          <section className="space-y-2 pt-2 border-t border-slate-100">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
              Quick Start
            </h3>
            <button
              id="btn-inspector-open-tct"
              type="button"
              onClick={() => onOpenBearingPlotter(null)}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 transition-colors cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Plot Lot from Bearings (TCT)</span>
            </button>
            <button
              id="btn-load-sample"
              type="button"
              onClick={onLoadSample}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Load Sample Apartment</span>
            </button>
            <button
              id="btn-clear-canvas"
              type="button"
              onClick={onClearPlan}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-600 bg-white hover:bg-slate-50 border border-slate-200 transition-colors cursor-pointer"
            >
              <span>Clear Canvas</span>
            </button>
          </section>
        </div>
      </aside>
    );
  }

  const renderRotationControls = (currentDeg: number, onSetAngle: (deg: number) => void) => (
    <section className="space-y-2.5 pt-3 border-t border-slate-100">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Rotation</h3>
        <div className="flex items-center gap-1.5">
          <button
            id="btn-prop-snap-15"
            type="button"
            title="Quick-snap current angle to nearest 15°"
            onClick={() => onSetAngle(snapAngleToStep(currentDeg, 15))}
            className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-1.5 py-0.5 rounded cursor-pointer transition-colors"
          >
            Snap 15°
          </button>
          <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-700">
            {roundToPrecision(normalizeAngle(currentDeg), 1)}°
          </span>
        </div>
      </div>

      <input
        id="prop-rotation-slider"
        type="range"
        min={0}
        max={359}
        step={1}
        value={Math.round(normalizeAngle(currentDeg))}
        onChange={(e) => onSetAngle(parseFloat(e.target.value))}
        className="w-full accent-blue-700 cursor-pointer"
      />

      <div className="grid grid-cols-3 gap-1">
        {[0, 45, 90, 135, 180, 270].map((deg) => (
          <button
            key={deg}
            type="button"
            onClick={() => onSetAngle(deg)}
            className={`py-1 rounded text-[11px] font-mono font-medium border transition-colors cursor-pointer ${
              Math.round(normalizeAngle(currentDeg)) === deg
                ? 'bg-blue-700 text-white border-blue-700'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {deg}°
          </button>
        ))}
      </div>

      <NumberField
        id="prop-rotation-input"
        label="Exact Angle"
        value={normalizeAngle(currentDeg)}
        unit="°"
        min={0}
        max={360}
        step={5}
        onChange={(val) => onSetAngle(normalizeAngle(val))}
      />

      {selectedItem && (
        <div className="space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Rotate by Angle</span>
          {renderCustomAngleRotateRow([selectedItem.id], 'prop-rotate-by-input')}
        </div>
      )}
    </section>
  );

  return (
    <aside
      id="right-properties-panel"
      aria-label="Selected item properties"
      className="w-72 shrink-0 bg-white border-l border-slate-200 flex flex-col z-10 overflow-hidden"
    >
      {/* Selected Item Header */}
      <div className="p-3.5 border-b border-slate-200 bg-slate-50/60 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
            {selectedItem.type}
          </span>
          <h2 className="text-sm font-semibold text-slate-900 truncate mt-1">
            {getItemTitle(selectedItem)}
          </h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            id="btn-prop-rotate-ccw"
            type="button"
            title="Rotate -90°"
            onClick={() => onRotateItems([selectedItem.id], -90)}
            className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-slate-950 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            id="btn-prop-rotate-cw"
            type="button"
            title="Rotate +90° (R)"
            onClick={() => onRotateItems([selectedItem.id], 90)}
            className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-slate-950 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            id="btn-prop-duplicate"
            type="button"
            title="Duplicate Item"
            onClick={() => onDuplicateItems([selectedItem.id])}
            className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-slate-950 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Property Controls */}
      <div className="p-4 space-y-4 overflow-y-auto flex-1">
        {/* LOT BOUNDARY PROPERTIES */}
        {selectedItem.type === 'lot-boundary' && (() => {
          const lot = selectedItem as LotBoundaryItem;
          const area = computePolygonArea(lot.points);
          const perimeter = computePolygonPerimeter(lot.points);
          return (
            <>
              <section className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-teal-200 bg-teal-50/70 p-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-700">
                      Lot Area
                    </div>
                    <div
                      id="prop-lot-area"
                      className="text-sm font-bold font-mono tabular-nums text-teal-950 mt-0.5"
                    >
                      {formatArea(area)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Perimeter
                    </div>
                    <div
                      id="prop-lot-perimeter"
                      className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5"
                    >
                      {formatMeters(perimeter)}
                    </div>
                  </div>
                </div>

                <button
                  id="btn-edit-lot-bearings"
                  type="button"
                  onClick={() => onOpenBearingPlotter(lot)}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 transition-colors cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Edit Bearings (TCT Table)</span>
                </button>
              </section>

              <section className="space-y-2 pt-3 border-t border-slate-100">
                <label htmlFor="prop-lot-label" className="text-[11px] font-medium text-slate-500">
                  Lot Label
                </label>
                <input
                  id="prop-lot-label"
                  type="text"
                  value={lot.label}
                  onChange={(e) =>
                    onUpdateItem(lot.id, (p) =>
                      p.type === 'lot-boundary' ? { ...p, label: e.target.value } : p
                    )
                  }
                  className="w-full rounded-md border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 px-2.5 py-1.5 text-xs font-medium text-slate-900 outline-none"
                />

                <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 pt-1">
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={lot.showEdgeLengths}
                      onChange={() =>
                        onUpdateItem(lot.id, (p) =>
                          p.type === 'lot-boundary'
                            ? { ...p, showEdgeLengths: !p.showEdgeLengths }
                            : p
                        )
                      }
                      className="h-3.5 w-3.5 accent-blue-700 rounded cursor-pointer"
                    />
                    <span>Edge lengths</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      id="prop-lot-show-bearings"
                      type="checkbox"
                      checked={Boolean(lot.showBearings)}
                      onChange={() =>
                        onUpdateItem(lot.id, (p) =>
                          p.type === 'lot-boundary'
                            ? { ...p, showBearings: !p.showBearings }
                            : p
                        )
                      }
                      className="h-3.5 w-3.5 accent-teal-700 rounded cursor-pointer"
                    />
                    <span>Bearings</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={lot.showArea}
                      onChange={() =>
                        onUpdateItem(lot.id, (p) =>
                          p.type === 'lot-boundary' ? { ...p, showArea: !p.showArea } : p
                        )
                      }
                      className="h-3.5 w-3.5 accent-blue-700 rounded cursor-pointer"
                    />
                    <span>Area tag</span>
                  </label>
                </div>
              </section>

              {/* Editable Boundary Edges with Quadrant Bearings */}
              <section className="space-y-2 pt-3 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    Boundary Lines &amp; Bearings
                  </h3>
                  <span className="text-[10px] font-mono text-slate-400">
                    {lot.points.length} sides
                  </span>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {lot.points.map((pt, idx) => {
                    const nextIdx = (idx + 1) % lot.points.length;
                    const next = lot.points[nextIdx];
                    const len = Math.hypot(next.x - pt.x, next.y - pt.y);
                    const bearing = formatQuadrantBearing(pt, next);
                    return (
                      <div
                        key={`edge-${idx}`}
                        className="flex flex-col gap-1 bg-slate-50/80 border border-slate-200/80 rounded-md px-2 py-1.5"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-mono font-bold text-teal-700">
                            {idx + 1}-{nextIdx + 1}
                          </span>
                          <span className="text-[10px] font-mono font-semibold text-slate-700 truncate">
                            {bearing}
                          </span>
                        </div>
                        <div className="relative flex items-center">
                          <input
                            id={`prop-lot-edge-${idx}`}
                            type="number"
                            value={roundToPrecision(len, 2)}
                            min={0.2}
                            step={0.5}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              if (Number.isFinite(val) && val >= 0.2) {
                                onUpdateItem(lot.id, (p) =>
                                  p.type === 'lot-boundary'
                                    ? { ...p, points: updatePolygonEdgeLength(p.points, idx, val) }
                                    : p
                                );
                              }
                            }}
                            className="w-full rounded border border-slate-200 bg-white pl-2 pr-6 py-0.5 text-xs font-mono tabular-nums text-slate-900 outline-none focus:border-blue-500"
                          />
                          <span className="absolute right-2 text-[10px] font-mono text-slate-400 pointer-events-none">
                            m
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Corner Coordinates (X, Y) */}
              <section className="space-y-2 pt-3 border-t border-slate-100">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Corner Coordinates (m)
                </h3>
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                  {lot.points.map((pt, idx) => (
                    <div
                      key={`corner-${idx}`}
                      className="flex items-center gap-1.5"
                    >
                      <span className="text-[10px] font-mono font-bold text-slate-500 w-6 shrink-0">
                        P{idx + 1}
                      </span>
                      <input
                        aria-label={`Corner ${idx + 1} X`}
                        type="number"
                        step={0.5}
                        value={roundToPrecision(pt.x, 2)}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (Number.isFinite(val)) {
                            onUpdateItem(lot.id, (p) =>
                              p.type === 'lot-boundary'
                                ? {
                                    ...p,
                                    points: p.points.map((v, i) =>
                                      i === idx ? { ...v, x: val } : v
                                    ),
                                  }
                                : p
                            );
                          }
                        }}
                        className="w-full rounded border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 px-1.5 py-1 text-xs font-mono tabular-nums text-slate-900 outline-none"
                      />
                      <input
                        aria-label={`Corner ${idx + 1} Y`}
                        type="number"
                        step={0.5}
                        value={roundToPrecision(pt.y, 2)}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (Number.isFinite(val)) {
                            onUpdateItem(lot.id, (p) =>
                              p.type === 'lot-boundary'
                                ? {
                                    ...p,
                                    points: p.points.map((v, i) =>
                                      i === idx ? { ...v, y: val } : v
                                    ),
                                  }
                                : p
                            );
                          }
                        }}
                        className="w-full rounded border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 px-1.5 py-1 text-xs font-mono tabular-nums text-slate-900 outline-none"
                      />
                      <button
                        type="button"
                        disabled={lot.points.length <= 3}
                        title={
                          lot.points.length <= 3
                            ? 'Minimum 3 corners required'
                            : `Remove Corner P${idx + 1}`
                        }
                        onClick={() =>
                          onUpdateItem(lot.id, (p) =>
                            p.type === 'lot-boundary' && p.points.length > 3
                              ? { ...p, points: p.points.filter((_, i) => i !== idx) }
                              : p
                          )
                        }
                        className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-slate-400 cursor-pointer disabled:cursor-not-allowed shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>

              {/* Plot Next Corner by Distance & Angle */}
              <section className="space-y-2 pt-3 border-t border-slate-100">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Add Corner from P{lot.points.length}
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <NumberField
                    id="prop-lot-add-dist"
                    label="Distance"
                    value={nextCornerDist}
                    min={0.5}
                    max={200}
                    step={0.5}
                    onChange={setNextCornerDist}
                  />
                  <NumberField
                    id="prop-lot-add-angle"
                    label="Angle"
                    value={nextCornerAngle}
                    unit="°"
                    min={0}
                    max={360}
                    step={15}
                    onChange={setNextCornerAngle}
                  />
                </div>
                <button
                  id="btn-lot-add-corner"
                  type="button"
                  onClick={() => {
                    const last = lot.points[lot.points.length - 1];
                    const rad = (nextCornerAngle * Math.PI) / 180;
                    const newPt = {
                      x: roundToPrecision(last.x + Math.cos(rad) * Math.max(0.5, nextCornerDist), 2),
                      y: roundToPrecision(last.y + Math.sin(rad) * Math.max(0.5, nextCornerDist), 2),
                    };
                    onUpdateItem(lot.id, (p) =>
                      p.type === 'lot-boundary' ? { ...p, points: [...p.points, newPt] } : p
                    );
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md border border-teal-200 bg-teal-50 hover:bg-teal-100 text-xs font-medium text-teal-800 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Append Corner P{lot.points.length + 1}</span>
                </button>
              </section>

              <section className="space-y-2 pt-3 border-t border-slate-100">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Rotate Lot
                </h3>
                <div className="grid grid-cols-3 gap-1">
                  {[-90, -45, -15, 15, 45, 90].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => onRotateItems([lot.id], delta)}
                      className="py-1 rounded text-[11px] font-mono font-medium border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 text-slate-700 cursor-pointer transition-colors"
                    >
                      {delta > 0 ? `+${delta}°` : `${delta}°`}
                    </button>
                  ))}
                </div>
                {renderCustomAngleRotateRow([lot.id], 'prop-lot-rotate-angle')}
              </section>
            </>
          );
        })()}

        {/* WALL PROPERTIES */}
        {selectedItem.type === 'wall' && (() => {
          const wall = selectedItem as WallItem;
          const length = getWallLength(wall);
          const angle = getWallAngleDeg(wall);
          return (
            <>
              <section className="space-y-2.5">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Dimensions
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <NumberField
                    id="prop-wall-length"
                    label="Length"
                    value={length}
                    min={0.1}
                    max={50}
                    step={0.25}
                    onChange={(val) =>
                      onUpdateItem(wall.id, (prev) =>
                        prev.type === 'wall'
                          ? updateWallByLengthAndAngle(prev, val, getWallAngleDeg(prev))
                          : prev
                      )
                    }
                  />
                  <NumberField
                    id="prop-wall-thickness"
                    label="Thickness"
                    value={wall.thickness}
                    min={0.05}
                    max={0.8}
                    step={0.05}
                    onChange={(val) =>
                      onUpdateItem(wall.id, (prev) =>
                        prev.type === 'wall'
                          ? { ...prev, thickness: Math.max(0.05, Math.min(0.8, val)) }
                          : prev
                      )
                    }
                  />
                </div>
                <div className="flex gap-1">
                  {[
                    { label: 'Partition 0.12m', val: 0.12 },
                    { label: 'Std 0.15m', val: 0.15 },
                    { label: 'Exterior 0.20m', val: 0.2 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        onUpdateItem(wall.id, (prev) =>
                          prev.type === 'wall' ? { ...prev, thickness: preset.val } : prev
                        )
                      }
                      className={`flex-1 py-1 px-1 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                        Math.abs(wall.thickness - preset.val) < 0.005
                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {preset.val.toFixed(2)}m
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-2.5 pt-3 border-t border-slate-100">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Endpoints (Meters)
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <NumberField
                    id="prop-wall-x1"
                    label="Start X"
                    value={wall.x1}
                    step={0.5}
                    onChange={(val) =>
                      onUpdateItem(wall.id, (p) => (p.type === 'wall' ? { ...p, x1: val } : p))
                    }
                  />
                  <NumberField
                    id="prop-wall-y1"
                    label="Start Y"
                    value={wall.y1}
                    step={0.5}
                    onChange={(val) =>
                      onUpdateItem(wall.id, (p) => (p.type === 'wall' ? { ...p, y1: val } : p))
                    }
                  />
                  <NumberField
                    id="prop-wall-x2"
                    label="End X"
                    value={wall.x2}
                    step={0.5}
                    onChange={(val) =>
                      onUpdateItem(wall.id, (p) => (p.type === 'wall' ? { ...p, x2: val } : p))
                    }
                  />
                  <NumberField
                    id="prop-wall-y2"
                    label="End Y"
                    value={wall.y2}
                    step={0.5}
                    onChange={(val) =>
                      onUpdateItem(wall.id, (p) => (p.type === 'wall' ? { ...p, y2: val } : p))
                    }
                  />
                </div>
              </section>

              {renderRotationControls(angle, (deg) =>
                onUpdateItem(wall.id, (prev) =>
                  prev.type === 'wall'
                    ? updateWallByLengthAndAngle(prev, getWallLength(prev), deg)
                    : prev
                )
              )}
            </>
          );
        })()}

        {/* DOOR PROPERTIES */}
        {selectedItem.type === 'door' && (() => {
          const door = selectedItem as DoorItem;
          return (
            <>
              <section className="space-y-2.5">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Dimensions
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <NumberField
                    id="prop-door-width"
                    label="Door Width"
                    value={door.width}
                    min={0.5}
                    max={2.5}
                    step={0.05}
                    onChange={(val) =>
                      onUpdateItem(door.id, (p) =>
                        p.type === 'door' ? { ...p, width: Math.max(0.5, Math.min(2.5, val)) } : p
                      )
                    }
                  />
                  <NumberField
                    id="prop-door-thickness"
                    label="Wall Depth"
                    value={door.thickness}
                    min={0.08}
                    max={0.6}
                    step={0.02}
                    onChange={(val) =>
                      onUpdateItem(door.id, (p) =>
                        p.type === 'door'
                          ? { ...p, thickness: Math.max(0.08, Math.min(0.6, val)) }
                          : p
                      )
                    }
                  />
                </div>
              </section>

              <section className="space-y-2.5 pt-3 border-t border-slate-100">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Swing Arc
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    id="btn-door-flip-hinge"
                    type="button"
                    onClick={() =>
                      onUpdateItem(door.id, (p) =>
                        p.type === 'door'
                          ? {
                              ...p,
                              swingDirection: p.swingDirection === 'left' ? 'right' : 'left',
                            }
                          : p
                      )
                    }
                    className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                    <span>Hinge: {door.swingDirection === 'left' ? 'Left' : 'Right'}</span>
                  </button>
                  <button
                    id="btn-door-flip-side"
                    type="button"
                    onClick={() =>
                      onUpdateItem(door.id, (p) =>
                        p.type === 'door' ? { ...p, swingInward: !p.swingInward } : p
                      )
                    }
                    className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    <FlipVertical2 className="w-3.5 h-3.5" />
                    <span>{door.swingInward ? 'Side A' : 'Side B'}</span>
                  </button>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                    <span>Open Angle</span>
                    <span className="font-mono font-semibold text-slate-700">
                      {Math.round(door.openAngle)}°
                    </span>
                  </div>
                  <input
                    id="prop-door-open-angle"
                    type="range"
                    min={30}
                    max={150}
                    step={5}
                    value={door.openAngle}
                    onChange={(e) =>
                      onUpdateItem(door.id, (p) =>
                        p.type === 'door' ? { ...p, openAngle: parseFloat(e.target.value) } : p
                      )
                    }
                    className="w-full accent-blue-700 cursor-pointer"
                  />
                </div>
              </section>

              <section className="space-y-2.5 pt-3 border-t border-slate-100">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Position
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <NumberField
                    id="prop-door-x"
                    label="Center X"
                    value={door.x}
                    step={0.25}
                    onChange={(val) =>
                      onUpdateItem(door.id, (p) => (p.type === 'door' ? { ...p, x: val } : p))
                    }
                  />
                  <NumberField
                    id="prop-door-y"
                    label="Center Y"
                    value={door.y}
                    step={0.25}
                    onChange={(val) =>
                      onUpdateItem(door.id, (p) => (p.type === 'door' ? { ...p, y: val } : p))
                    }
                  />
                </div>
              </section>

              {renderRotationControls(door.rotation, (deg) =>
                onUpdateItem(door.id, (p) => (p.type === 'door' ? { ...p, rotation: deg } : p))
              )}
            </>
          );
        })()}

        {/* WINDOW PROPERTIES */}
        {selectedItem.type === 'window' && (() => {
          const win = selectedItem as WindowItem;
          return (
            <>
              <section className="space-y-2.5">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Dimensions
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <NumberField
                    id="prop-window-width"
                    label="Width"
                    value={win.width}
                    min={0.4}
                    max={6.0}
                    step={0.1}
                    onChange={(val) =>
                      onUpdateItem(win.id, (p) =>
                        p.type === 'window'
                          ? { ...p, width: Math.max(0.4, Math.min(6.0, val)) }
                          : p
                      )
                    }
                  />
                  <NumberField
                    id="prop-window-thickness"
                    label="Wall Depth"
                    value={win.thickness}
                    min={0.08}
                    max={0.6}
                    step={0.02}
                    onChange={(val) =>
                      onUpdateItem(win.id, (p) =>
                        p.type === 'window'
                          ? { ...p, thickness: Math.max(0.08, Math.min(0.6, val)) }
                          : p
                      )
                    }
                  />
                </div>
              </section>

              <section className="space-y-2.5 pt-3 border-t border-slate-100">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Position
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <NumberField
                    id="prop-window-x"
                    label="Center X"
                    value={win.x}
                    step={0.25}
                    onChange={(val) =>
                      onUpdateItem(win.id, (p) => (p.type === 'window' ? { ...p, x: val } : p))
                    }
                  />
                  <NumberField
                    id="prop-window-y"
                    label="Center Y"
                    value={win.y}
                    step={0.25}
                    onChange={(val) =>
                      onUpdateItem(win.id, (p) => (p.type === 'window' ? { ...p, y: val } : p))
                    }
                  />
                </div>
              </section>

              {renderRotationControls(win.rotation, (deg) =>
                onUpdateItem(win.id, (p) => (p.type === 'window' ? { ...p, rotation: deg } : p))
              )}
            </>
          );
        })()}

        {/* FURNITURE PROPERTIES */}
        {selectedItem.type === 'furniture' && (() => {
          const furn = selectedItem as FurnitureItem;
          const presets = FURNITURE_DEFAULTS[furn.kind].presets;
          return (
            <>
              <section className="space-y-2">
                <label htmlFor="prop-furn-label" className="text-[11px] font-medium text-slate-500">
                  Label
                </label>
                <input
                  id="prop-furn-label"
                  type="text"
                  value={furn.label}
                  onChange={(e) =>
                    onUpdateItem(furn.id, (p) =>
                      p.type === 'furniture' ? { ...p, label: e.target.value } : p
                    )
                  }
                  className="w-full rounded-md border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 px-2.5 py-1.5 text-xs text-slate-900 outline-none"
                />
              </section>

              <section className="space-y-2.5 pt-3 border-t border-slate-100">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Dimensions
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <NumberField
                    id="prop-furn-width"
                    label="Width"
                    value={furn.width}
                    min={0.4}
                    max={8}
                    step={0.1}
                    onChange={(val) =>
                      onUpdateItem(furn.id, (p) =>
                        p.type === 'furniture'
                          ? { ...p, width: Math.max(0.4, Math.min(8, val)) }
                          : p
                      )
                    }
                  />
                  <NumberField
                    id="prop-furn-height"
                    label="Depth"
                    value={furn.height}
                    min={0.4}
                    max={8}
                    step={0.1}
                    onChange={(val) =>
                      onUpdateItem(furn.id, (p) =>
                        p.type === 'furniture'
                          ? { ...p, height: Math.max(0.4, Math.min(8, val)) }
                          : p
                      )
                    }
                  />
                </div>

                {/* Standard Size Presets */}
                <div className="space-y-1">
                  <span className="text-[10px] font-medium text-slate-400">Quick Presets</span>
                  <div className="grid grid-cols-3 gap-1">
                    {presets.map((preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() =>
                          onUpdateItem(furn.id, (p) =>
                            p.type === 'furniture'
                              ? {
                                  ...p,
                                  width: preset.width,
                                  height: preset.height,
                                  label: `${preset.name} ${furn.kind.charAt(0).toUpperCase() + furn.kind.slice(1)}`,
                                }
                              : p
                          )
                        }
                        className="py-1 px-1.5 rounded text-[10px] font-medium border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 text-slate-600 transition-colors cursor-pointer truncate"
                      >
                        {preset.name}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              <section className="space-y-2.5 pt-3 border-t border-slate-100">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Position
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <NumberField
                    id="prop-furn-x"
                    label="Center X"
                    value={furn.x}
                    step={0.25}
                    onChange={(val) =>
                      onUpdateItem(furn.id, (p) => (p.type === 'furniture' ? { ...p, x: val } : p))
                    }
                  />
                  <NumberField
                    id="prop-furn-y"
                    label="Center Y"
                    value={furn.y}
                    step={0.25}
                    onChange={(val) =>
                      onUpdateItem(furn.id, (p) => (p.type === 'furniture' ? { ...p, y: val } : p))
                    }
                  />
                </div>
              </section>

              {renderRotationControls(furn.rotation, (deg) =>
                onUpdateItem(furn.id, (p) =>
                  p.type === 'furniture' ? { ...p, rotation: deg } : p
                )
              )}
            </>
          );
        })()}

        {/* ROOM LABEL PROPERTIES */}
        {selectedItem.type === 'room-label' && (() => {
          const label = selectedItem as RoomLabelItem;
          return (
            <>
              <section className="space-y-2.5">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Room Text
                </h3>
                <div className="space-y-1">
                  <label htmlFor="prop-label-text" className="text-[11px] font-medium text-slate-500">
                    Room Name
                  </label>
                  <input
                    ref={labelInputRef}
                    id="prop-label-text"
                    type="text"
                    value={label.text}
                    onChange={(e) =>
                      onUpdateItem(label.id, (p) =>
                        p.type === 'room-label' ? { ...p, text: e.target.value } : p
                      )
                    }
                    className="w-full rounded-md border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 px-2.5 py-1.5 text-xs font-medium text-slate-900 outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="prop-label-sublabel"
                    className="text-[11px] font-medium text-slate-500"
                  >
                    Area / Subtitle
                  </label>
                  <input
                    id="prop-label-sublabel"
                    type="text"
                    value={label.sublabel}
                    placeholder="e.g. 18.5 m²"
                    onChange={(e) =>
                      onUpdateItem(label.id, (p) =>
                        p.type === 'room-label' ? { ...p, sublabel: e.target.value } : p
                      )
                    }
                    className="w-full rounded-md border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 px-2.5 py-1.5 text-xs font-mono text-slate-800 outline-none"
                  />
                </div>

                <NumberField
                  id="prop-label-fontsize"
                  label="Font Size"
                  value={label.fontSize}
                  unit="px"
                  min={9}
                  max={36}
                  step={1}
                  onChange={(val) =>
                    onUpdateItem(label.id, (p) =>
                      p.type === 'room-label'
                        ? { ...p, fontSize: Math.max(9, Math.min(36, val)) }
                        : p
                    )
                  }
                />
              </section>

              <section className="space-y-2.5 pt-3 border-t border-slate-100">
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Position
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <NumberField
                    id="prop-label-x"
                    label="Center X"
                    value={label.x}
                    step={0.25}
                    onChange={(val) =>
                      onUpdateItem(label.id, (p) =>
                        p.type === 'room-label' ? { ...p, x: val } : p
                      )
                    }
                  />
                  <NumberField
                    id="prop-label-y"
                    label="Center Y"
                    value={label.y}
                    step={0.25}
                    onChange={(val) =>
                      onUpdateItem(label.id, (p) =>
                        p.type === 'room-label' ? { ...p, y: val } : p
                      )
                    }
                  />
                </div>
              </section>

              {renderRotationControls(label.rotation, (deg) =>
                onUpdateItem(label.id, (p) =>
                  p.type === 'room-label' ? { ...p, rotation: deg } : p
                )
              )}
            </>
          );
        })()}
      </div>

      {/* Delete Selected Item Action */}
      <div className="p-3.5 border-t border-slate-200 bg-slate-50/60">
        <button
          id="btn-delete-selected"
          type="button"
          onClick={() => onDeleteItems([selectedItem.id])}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete Item</span>
          <kbd className="text-[10px] font-mono bg-white/80 text-red-600 px-1.5 py-0.5 rounded border border-red-200">
            Del
          </kbd>
        </button>
      </div>
    </aside>
  );
};
