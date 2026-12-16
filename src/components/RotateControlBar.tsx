import { Crosshair, Magnet, RotateCcw, RotateCw, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { FloorPlanItem, Point2D } from '../types/floorplan';
import { getItemPrimaryAngleDeg, normalizeAngle, snapAngleToStep } from '../utils/geometry';

export type RotationSnapStep = 0 | 15 | 30 | 45 | 90;

interface RotateControlBarProps {
  selectedItems: FloorPlanItem[];
  basePoint: Point2D | null;
  liveDeltaDeg: number | null;
  rotationSnapStep: RotationSnapStep;
  onChangeRotationSnapStep: (step: RotationSnapStep) => void;
  onRotateByDelta: (deltaDeg: number) => void;
  onSetAbsoluteAngle: (angleDeg: number) => void;
  onResetBasePoint: () => void;
  onClose: () => void;
}

const SNAP_STEPS: { value: RotationSnapStep; label: string }[] = [
  { value: 0, label: 'Free' },
  { value: 15, label: '15°' },
  { value: 30, label: '30°' },
  { value: 45, label: '45°' },
  { value: 90, label: '90°' },
];

const QUICK_DELTAS = [-90, -45, -15, 15, 45, 90];

export const RotateControlBar: React.FC<RotateControlBarProps> = ({
  selectedItems,
  basePoint,
  liveDeltaDeg,
  rotationSnapStep,
  onChangeRotationSnapStep,
  onRotateByDelta,
  onSetAbsoluteAngle,
  onResetBasePoint,
  onClose,
}) => {
  const singleItem = selectedItems.length === 1 ? selectedItems[0] : null;
  const currentAngle = singleItem ? getItemPrimaryAngleDeg(singleItem) : null;
  // Absolute "Set °" only applies when rotating a single angled item around its own center
  const canSetAbsolute = currentAngle !== null && basePoint === null;

  const [mode, setMode] = useState<'delta' | 'set'>('delta');
  const [angleText, setAngleText] = useState('45');
  const inputRef = useRef<HTMLInputElement>(null);

  const effectiveMode = mode === 'set' && !canSetAbsolute ? 'delta' : mode;

  useEffect(() => {
    if (basePoint) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [basePoint]);

  if (selectedItems.length === 0) return null;

  const parsedAngle = parseFloat(angleText);
  const isValidAngle = Number.isFinite(parsedAngle);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidAngle) return;
    if (effectiveMode === 'set' && canSetAbsolute) {
      onSetAbsoluteAngle(normalizeAngle(parsedAngle));
    } else if (parsedAngle !== 0) {
      onRotateByDelta(parsedAngle);
    }
  };

  const handleSnapCurrentAngle = () => {
    if (currentAngle === null) return;
    const step = rotationSnapStep > 0 ? rotationSnapStep : 15;
    const snapped = snapAngleToStep(currentAngle, step);
    onSetAbsoluteAngle(snapped);
  };

  return (
    <div
      id="rotate-control-bar"
      role="dialog"
      aria-label="Rotate selected objects around base point"
      className="absolute top-3.5 left-1/2 -translate-x-1/2 z-20 w-max max-w-[calc(100%-24px)] bg-white/97 backdrop-blur-md border border-blue-200/90 rounded-xl shadow-[0_8px_28px_rgba(15,23,42,0.14)] px-3 py-2.5 space-y-2"
    >
      {/* Row 0: Interactive Base Point Status Banner */}
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
        {basePoint ? (
          <div
            id="rotate-basepoint-status"
            className="flex items-center gap-1.5 text-[11px] text-teal-900"
          >
            <span className="inline-flex items-center gap-1 font-mono font-bold text-[10px] px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-800">
              <Crosshair className="w-3 h-3" />
              Base ({basePoint.x.toFixed(2)}, {basePoint.y.toFixed(2)} m)
            </span>
            <span className="text-slate-500">
              Move &amp; click canvas to rotate, or enter angle
            </span>
            {liveDeltaDeg !== null && (
              <span
                id="rotate-live-delta"
                className="font-mono font-bold text-[10px] px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700"
              >
                {liveDeltaDeg > 0 ? `+${liveDeltaDeg}°` : `${liveDeltaDeg}°`}
              </span>
            )}
          </div>
        ) : (
          <div
            id="rotate-basepoint-status"
            className="flex items-center gap-1.5 text-[11px] text-blue-900"
          >
            <span className="inline-flex items-center gap-1 font-semibold text-[10px] px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700">
              <Crosshair className="w-3 h-3" />
              Pick Base Point
            </span>
            <span className="text-slate-500">
              Click any corner or point on canvas as pivot (OSNAP active)
            </span>
          </div>
        )}

        <div className="flex items-center gap-1 shrink-0">
          {basePoint && (
            <button
              id="btn-repick-basepoint"
              type="button"
              onClick={onResetBasePoint}
              className="px-2 py-0.5 rounded text-[10px] font-semibold border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer transition-colors"
            >
              Re-pick Base
            </button>
          )}
          <button
            id="btn-close-rotate-bar"
            type="button"
            onClick={onClose}
            title="Cancel Rotate Mode (Esc)"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Row 1: Specific Angle Form + Mode Toggle */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          <div className="w-6 h-6 rounded-md bg-blue-700 text-white flex items-center justify-center shrink-0">
            <RotateCw className="w-3.5 h-3.5" />
          </div>
          <div className="leading-tight">
            <span className="text-[11px] font-bold text-slate-900">
              Rotate {selectedItems.length > 1 ? `${selectedItems.length} Objects` : 'Object'}
            </span>
            {currentAngle !== null && (
              <span
                id="rotate-current-angle"
                className="ml-1.5 text-[10px] font-mono font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded"
              >
                {currentAngle}°
              </span>
            )}
          </div>
        </div>

        {/* Relative vs Absolute Mode Toggle (when single angled item without custom base point) */}
        {canSetAbsolute && (
          <div className="flex items-center rounded-md border border-slate-200 bg-slate-100/80 p-0.5 text-[10px] font-semibold">
            <button
              id="btn-rotate-mode-delta"
              type="button"
              onClick={() => {
                setMode('delta');
                setAngleText('45');
              }}
              className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                effectiveMode === 'delta'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              By Δ°
            </button>
            <button
              id="btn-rotate-mode-set"
              type="button"
              onClick={() => {
                setMode('set');
                setAngleText(String(currentAngle ?? 0));
              }}
              className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                effectiveMode === 'set'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Set °
            </button>
          </div>
        )}

        {/* Specific Angle Numeric Input */}
        <div className="relative flex items-center">
          <input
            ref={inputRef}
            id="rotate-angle-input"
            type="number"
            step="any"
            value={angleText}
            onChange={(e) => setAngleText(e.target.value)}
            aria-label="Specific rotation angle in degrees"
            placeholder="Angle"
            className="w-20 rounded-md border border-slate-300 bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 pl-2 pr-5 py-1 text-xs font-mono font-semibold tabular-nums text-slate-900 outline-none"
          />
          <span className="absolute right-2 text-[10px] font-mono text-slate-400 pointer-events-none">
            °
          </span>
        </div>

        {effectiveMode === 'delta' ? (
          <div className="flex items-center gap-1">
            <button
              id="btn-rotate-ccw-custom"
              type="button"
              disabled={!isValidAngle || parsedAngle === 0}
              onClick={() => isValidAngle && onRotateByDelta(-Math.abs(parsedAngle))}
              title="Rotate Counter-Clockwise by this angle"
              className="flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>CCW</span>
            </button>
            <button
              id="btn-apply-rotate"
              type="submit"
              disabled={!isValidAngle || parsedAngle === 0}
              title="Rotate Clockwise (or apply signed angle) [Enter]"
              className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-[11px] font-semibold text-white disabled:opacity-40 cursor-pointer transition-colors"
            >
              <RotateCw className="w-3 h-3" />
              <span>Rotate</span>
            </button>
          </div>
        ) : (
          <button
            id="btn-apply-rotate"
            type="submit"
            disabled={!isValidAngle}
            className="px-2.5 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-[11px] font-semibold text-white disabled:opacity-40 cursor-pointer transition-colors"
          >
            Set {isValidAngle ? `${normalizeAngle(parsedAngle)}°` : 'Angle'}
          </button>
        )}
      </form>

      {/* Row 2: Quick-Snap Increment Selector + Quick Angle Chips */}
      <div className="flex items-center justify-between gap-2.5 pt-1.5 border-t border-slate-100 flex-wrap">
        {/* Quick-Snap Angle Step Selector (controls base-point sweep & handle snapping) */}
        <div className="flex items-center gap-1">
          <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-0.5">
            <Magnet className="w-3 h-3 text-emerald-600" />
            Snap
          </span>
          {SNAP_STEPS.map((step) => (
            <button
              key={step.value}
              id={`btn-rot-snap-${step.value}`}
              type="button"
              onClick={() => onChangeRotationSnapStep(step.value)}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border cursor-pointer transition-colors ${
                rotationSnapStep === step.value
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {step.label}
            </button>
          ))}
          {canSetAbsolute && (
            <button
              id="btn-rotate-snap-nearest"
              type="button"
              onClick={handleSnapCurrentAngle}
              title={`Snap current angle (${currentAngle}°) to nearest ${rotationSnapStep > 0 ? rotationSnapStep : 15}°`}
              className="ml-1 px-2 py-0.5 rounded text-[10px] font-semibold border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 cursor-pointer transition-colors"
            >
              Snap Nearest
            </button>
          )}
        </div>

        {/* One-Click Quick-Snap Delta Buttons */}
        <div className="flex items-center gap-1">
          {QUICK_DELTAS.map((delta) => (
            <button
              key={delta}
              id={`btn-quick-rot-${delta > 0 ? `p${delta}` : `m${Math.abs(delta)}`}`}
              type="button"
              onClick={() => onRotateByDelta(delta)}
              className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 text-slate-700 cursor-pointer transition-colors"
            >
              {delta > 0 ? `+${delta}°` : `${delta}°`}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
