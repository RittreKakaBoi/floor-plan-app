import { Check, CornerDownLeft, Lock, RotateCcw, X } from 'lucide-react';
import React from 'react';

interface DraftDimensionBarProps {
  mode: 'wall' | 'lot-boundary';
  lotCornerCount: number;
  liveLength: number;
  liveAngle: number;
  lengthInput: string;
  angleInput: string;
  lengthInputRef: React.RefObject<HTMLInputElement | null>;
  onLengthInputChange: (val: string) => void;
  onAngleInputChange: (val: string) => void;
  onCommitSegment: () => void;
  onClearOverrides: () => void;
  onCloseLot?: () => void;
  onFinishDraft: () => void;
}

export const DraftDimensionBar: React.FC<DraftDimensionBarProps> = ({
  mode,
  lotCornerCount,
  liveLength,
  liveAngle,
  lengthInput,
  angleInput,
  lengthInputRef,
  onLengthInputChange,
  onAngleInputChange,
  onCommitSegment,
  onClearOverrides,
  onCloseLot,
  onFinishDraft,
}) => {
  const isLot = mode === 'lot-boundary';
  const hasLengthLock = lengthInput.trim() !== '';
  const hasAngleLock = angleInput.trim() !== '';
  const hasAnyLock = hasLengthLock || hasAngleLock;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      onCommitSegment();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (hasAnyLock) {
        onClearOverrides();
        (e.target as HTMLInputElement).blur();
      } else {
        onFinishDraft();
      }
    }
  };

  return (
    <div
      id="draft-dimension-bar"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="absolute top-3.5 left-1/2 -translate-x-1/2 z-20 w-max max-w-[calc(100%-24px)] flex flex-wrap items-center gap-2 bg-white/96 backdrop-blur-sm border border-slate-200/95 rounded-xl px-3 py-2 shadow-[0_6px_20px_rgba(15,23,42,0.10)]"
    >
      {/* Mode Pill */}
      <span
        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md border shrink-0 ${
          isLot
            ? 'bg-teal-50 text-teal-800 border-teal-200'
            : 'bg-blue-50 text-blue-800 border-blue-200'
        }`}
      >
        {isLot ? `Lot · From P${lotCornerCount}` : 'Wall Segment'}
      </span>

      {/* Length Input */}
      <div className="flex items-center gap-1.5">
        <label
          htmlFor="draft-input-length"
          className="text-[11px] font-medium text-slate-500 flex items-center gap-1"
        >
          {hasLengthLock && <Lock className="w-2.5 h-2.5 text-blue-600" />}
          <span>Length</span>
        </label>
        <div className="relative flex items-center">
          <input
            ref={lengthInputRef}
            id="draft-input-length"
            type="number"
            min={0.1}
            max={500}
            step={0.25}
            value={lengthInput}
            placeholder={liveLength.toFixed(2)}
            onChange={(e) => onLengthInputChange(e.target.value)}
            onKeyDown={handleKeyDown}
            className={`w-20 rounded-md border pl-2 pr-6 py-1 text-xs font-mono tabular-nums outline-none transition-all ${
              hasLengthLock
                ? 'border-blue-500 bg-blue-50/50 text-slate-950 ring-2 ring-blue-500/15'
                : 'border-slate-200 bg-slate-50/70 text-slate-900 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15'
            }`}
          />
          <span className="absolute right-2 text-[10px] font-mono text-slate-400 pointer-events-none">
            m
          </span>
        </div>
      </div>

      {/* Angle Input */}
      <div className="flex items-center gap-1.5">
        <label
          htmlFor="draft-input-angle"
          className="text-[11px] font-medium text-slate-500 flex items-center gap-1"
        >
          {hasAngleLock && <Lock className="w-2.5 h-2.5 text-blue-600" />}
          <span>Angle</span>
        </label>
        <div className="relative flex items-center">
          <input
            id="draft-input-angle"
            type="number"
            min={-360}
            max={360}
            step={5}
            value={angleInput}
            placeholder={String(Math.round(liveAngle))}
            onChange={(e) => onAngleInputChange(e.target.value)}
            onKeyDown={handleKeyDown}
            className={`w-16 rounded-md border pl-2 pr-5 py-1 text-xs font-mono tabular-nums outline-none transition-all ${
              hasAngleLock
                ? 'border-blue-500 bg-blue-50/50 text-slate-950 ring-2 ring-blue-500/15'
                : 'border-slate-200 bg-slate-50/70 text-slate-900 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15'
            }`}
          />
          <span className="absolute right-1.5 text-[10px] font-mono text-slate-400 pointer-events-none">
            °
          </span>
        </div>

        {/* Quick cardinal angle buttons */}
        <div className="hidden lg:flex items-center gap-0.5">
          {[0, 90, 180, 270].map((deg) => (
            <button
              key={deg}
              type="button"
              onClick={() => onAngleInputChange(String(deg))}
              title={`Lock angle to ${deg}°`}
              className={`px-1.5 py-1 rounded text-[10px] font-mono border transition-colors cursor-pointer ${
                angleInput === String(deg)
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {deg}°
            </button>
          ))}
        </div>
      </div>

      {/* Clear Manual Locks */}
      {hasAnyLock && (
        <button
          id="btn-draft-clear-locks"
          type="button"
          onClick={onClearOverrides}
          title="Unlock length & angle (follow cursor)"
          className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Commit Segment */}
      <button
        id="btn-draft-commit-segment"
        type="button"
        onClick={onCommitSegment}
        disabled={liveLength < 0.15}
        title="Place segment (Enter)"
        className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
          isLot
            ? 'bg-teal-700 hover:bg-teal-800'
            : 'bg-blue-700 hover:bg-blue-800'
        }`}
      >
        <CornerDownLeft className="w-3.5 h-3.5" />
        <span>Place</span>
      </button>

      {/* Close Lot (when >= 3 corners plotted) */}
      {isLot && lotCornerCount >= 3 && onCloseLot && (
        <button
          id="btn-draft-close-lot"
          type="button"
          onClick={onCloseLot}
          title="Close lot boundary polygon"
          className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 transition-colors cursor-pointer"
        >
          <Check className="w-3.5 h-3.5" />
          <span>Close Lot</span>
        </button>
      )}

      {/* Done / Cancel */}
      <button
        id="btn-draft-cancel"
        type="button"
        onClick={onFinishDraft}
        title="Finish drafting (Esc)"
        className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
