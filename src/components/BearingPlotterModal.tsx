import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Compass,
  Navigation2,
  Plus,
  Sparkles,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type { LotBoundaryItem, Point2D } from '../types/floorplan';
import {
  computeTraverse,
  parsePhilippineTechnicalDescription,
  polygonToBearingCourses,
  SAMPLE_PH_TCT_TEXT,
  type BearingCourse,
} from '../utils/bearings';

interface BearingPlotterModalProps {
  /** If provided, opens pre-populated to edit this existing lot boundary */
  editingLot?: LotBoundaryItem | null;
  onClose: () => void;
  onPlotLot: (payload: {
    editingId?: string;
    label: string;
    points: Point2D[];
    showBearings: boolean;
  }) => void;
}

const DEFAULT_COURSES: BearingCourse[] = [
  { id: 'c1', ns: 'N', deg: 90, min: 0, sec: 0, ew: 'E', distance: 15 },
  { id: 'c2', ns: 'S', deg: 0, min: 0, sec: 0, ew: 'E', distance: 12 },
  { id: 'c3', ns: 'S', deg: 90, min: 0, sec: 0, ew: 'W', distance: 15 },
  { id: 'c4', ns: 'N', deg: 0, min: 0, sec: 0, ew: 'W', distance: 12 },
];

export const BearingPlotterModal: React.FC<BearingPlotterModalProps> = ({
  editingLot = null,
  onClose,
  onPlotLot,
}) => {
  const [activeTab, setActiveTab] = useState<'table' | 'paste'>('table');
  const [label, setLabel] = useState(editingLot?.label ?? 'Lot 1');
  const [courses, setCourses] = useState<BearingCourse[]>(() =>
    editingLot && editingLot.points.length >= 3
      ? polygonToBearingCourses(editingLot.points)
      : DEFAULT_COURSES
  );
  const [pasteText, setPasteText] = useState('');
  const [parseFeedback, setParseFeedback] = useState<string | null>(null);
  const [applyBowditch, setApplyBowditch] = useState(true);
  const [showBearings, setShowBearings] = useState(editingLot?.showBearings ?? true);

  const validCourses = useMemo(
    () => courses.filter((c) => Number.isFinite(c.distance) && c.distance > 0),
    [courses]
  );

  const traverse = useMemo(
    () => computeTraverse(validCourses, { applyBowditch }),
    [applyBowditch, validCourses]
  );

  const liveParsedPaste = useMemo(
    () => parsePhilippineTechnicalDescription(pasteText),
    [pasteText]
  );

  const updateCourse = (idx: number, patch: Partial<BearingCourse>) => {
    setCourses((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  };

  const addCourseRow = () => {
    setCourses((prev) => [
      ...prev,
      {
        id: `c_${Date.now()}_${prev.length}`,
        ns: 'N',
        deg: 0,
        min: 0,
        sec: 0,
        ew: 'E',
        distance: 10,
      },
    ]);
  };

  const removeCourseRow = (idx: number) => {
    setCourses((prev) => (prev.length > 3 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const handleLoadSample = () => {
    const parsed = parsePhilippineTechnicalDescription(SAMPLE_PH_TCT_TEXT);
    setCourses(parsed);
    setPasteText(SAMPLE_PH_TCT_TEXT);
    setLabel('Lot 1 · Cad-524-D');
    setParseFeedback(`Loaded ${parsed.length} boundary lines from sample PH TCT.`);
    setActiveTab('table');
  };

  const handleParsePaste = () => {
    const parsed = parsePhilippineTechnicalDescription(pasteText);
    if (parsed.length < 3) {
      setParseFeedback(
        parsed.length === 0
          ? 'No bearing lines detected. Example: 1-2 S. 89 deg. 54\' W., 49.48 m'
          : `Only ${parsed.length} lines detected (need at least 3 to form a closed lot).`
      );
      return;
    }
    setCourses(parsed);
    setParseFeedback(`Parsed ${parsed.length} bearing lines into the table.`);
    setActiveTab('table');
  };

  const handleSubmit = () => {
    if (traverse.points.length < 3) return;
    onPlotLot({
      editingId: editingLot?.id,
      label: label.trim() || 'Lot Boundary',
      points: traverse.points,
      showBearings,
    });
  };

  // Compute SVG viewBox for live preview
  const svgPreview = useMemo(() => {
    if (traverse.points.length < 2) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of traverse.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxY - minY);
    const pad = Math.max(w, h) * 0.16;
    const vbX = minX - pad;
    const vbY = minY - pad;
    const vbW = w + pad * 2;
    const vbH = h + pad * 2;
    const strokeW = Math.max(w, h) * 0.012;
    const dotR = Math.max(w, h) * 0.022;
    const fontSize = Math.max(w, h) * 0.055;
    const polyPoints = traverse.points.map((p) => `${p.x},${p.y}`).join(' ');

    return { vbX, vbY, vbW, vbH, strokeW, dotR, fontSize, polyPoints };
  }, [traverse.points]);

  const closureGood =
    traverse.closureErrorMeters <= 0.5 || traverse.precisionRatio >= 500;

  return (
    <div
      id="bearing-plotter-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bearing-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
              <Compass className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2
                id="bearing-modal-title"
                className="text-sm font-bold text-slate-900 truncate"
              >
                Plot Lot from Technical Description (PH Bearings)
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Enter N/S · deg · min · E/W · distance (m) or paste directly from a TCT / OCT
              </p>
            </div>
          </div>

          <button
            id="btn-tct-close-modal"
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left Column: Bearing Table / Quick Paste */}
          <div className="flex-1 min-w-0 flex flex-col p-5 overflow-hidden border-b md:border-b-0 md:border-r border-slate-200">
            {/* Top Controls: Lot Label & Mode Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3.5">
              <div className="flex items-center gap-2">
                <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                  <button
                    id="tab-tct-table"
                    type="button"
                    onClick={() => setActiveTab('table')}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                      activeTab === 'table'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Bearing Table ({courses.length})</span>
                  </button>
                  <button
                    id="tab-tct-paste"
                    type="button"
                    onClick={() => setActiveTab('paste')}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                      activeTab === 'paste'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>Paste Text</span>
                  </button>
                </div>

                <button
                  id="btn-tct-load-sample"
                  type="button"
                  onClick={handleLoadSample}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Load Sample TCT</span>
                </button>
              </div>

              <input
                id="tct-lot-label"
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Lot Label"
                aria-label="Lot label"
                className="w-44 rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-teal-600 px-2.5 py-1 text-xs font-medium text-slate-900 outline-none"
              />
            </div>

            {parseFeedback && (
              <div className="mb-3 px-3 py-1.5 rounded-lg text-xs bg-teal-50 border border-teal-200 text-teal-800 flex items-center justify-between gap-2">
                <span>{parseFeedback}</span>
                <button
                  type="button"
                  onClick={() => setParseFeedback(null)}
                  className="text-teal-600 hover:text-teal-900 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* TAB 1: STRUCTURED BEARING TABLE */}
            {activeTab === 'table' && (
              <div className="flex-1 min-h-0 flex flex-col">
                <div className="grid grid-cols-[44px_48px_56px_54px_50px_48px_1fr_28px] gap-1.5 px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-200">
                  <span>Line</span>
                  <span className="text-center">N/S</span>
                  <span className="text-center">Deg °</span>
                  <span className="text-center">Min ′</span>
                  <span className="text-center">Sec ″</span>
                  <span className="text-center">E/W</span>
                  <span>Dist (m)</span>
                  <span />
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-100 pr-1">
                  {courses.map((course, idx) => {
                    const nextNum = idx === courses.length - 1 ? 1 : idx + 2;
                    return (
                      <div
                        key={course.id}
                        className="grid grid-cols-[44px_48px_56px_54px_50px_48px_1fr_28px] gap-1.5 items-center py-1.5 px-2 hover:bg-slate-50/70"
                      >
                        <span className="text-xs font-mono font-semibold text-teal-700 tabular-nums">
                          {idx + 1}-{nextNum}
                        </span>

                        <button
                          type="button"
                          onClick={() =>
                            updateCourse(idx, { ns: course.ns === 'N' ? 'S' : 'N' })
                          }
                          title="Click to toggle N / S"
                          className="h-7 rounded border border-slate-200 bg-white hover:border-teal-500 text-xs font-mono font-bold text-slate-800 cursor-pointer transition-colors"
                        >
                          {course.ns}
                        </button>

                        <input
                          type="number"
                          aria-label={`Line ${idx + 1} degrees`}
                          min={0}
                          max={90}
                          value={course.deg}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            updateCourse(idx, {
                              deg: Number.isFinite(v) ? Math.max(0, Math.min(90, v)) : 0,
                            });
                          }}
                          className="h-7 w-full rounded border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-teal-600 px-1.5 text-xs font-mono tabular-nums text-center text-slate-900 outline-none"
                        />

                        <input
                          type="number"
                          aria-label={`Line ${idx + 1} minutes`}
                          min={0}
                          max={59}
                          value={course.min}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            updateCourse(idx, {
                              min: Number.isFinite(v) ? Math.max(0, Math.min(59, v)) : 0,
                            });
                          }}
                          className="h-7 w-full rounded border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-teal-600 px-1.5 text-xs font-mono tabular-nums text-center text-slate-900 outline-none"
                        />

                        <input
                          type="number"
                          aria-label={`Line ${idx + 1} seconds`}
                          min={0}
                          max={59}
                          value={course.sec}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            updateCourse(idx, {
                              sec: Number.isFinite(v) ? Math.max(0, Math.min(59, v)) : 0,
                            });
                          }}
                          className="h-7 w-full rounded border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-teal-600 px-1.5 text-xs font-mono tabular-nums text-center text-slate-500 outline-none"
                        />

                        <button
                          type="button"
                          onClick={() =>
                            updateCourse(idx, { ew: course.ew === 'E' ? 'W' : 'E' })
                          }
                          title="Click to toggle E / W"
                          className="h-7 rounded border border-slate-200 bg-white hover:border-teal-500 text-xs font-mono font-bold text-slate-800 cursor-pointer transition-colors"
                        >
                          {course.ew}
                        </button>

                        <input
                          type="number"
                          aria-label={`Line ${idx + 1} distance in meters`}
                          min={0.01}
                          step={0.01}
                          value={course.distance}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            updateCourse(idx, {
                              distance: Number.isFinite(v) ? Math.max(0, v) : 0,
                            });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && idx === courses.length - 1) {
                              e.preventDefault();
                              addCourseRow();
                            }
                          }}
                          className="h-7 w-full rounded border border-slate-200 bg-slate-50/60 focus:bg-white focus:border-teal-600 px-2 text-xs font-mono tabular-nums text-slate-900 outline-none"
                        />

                        <button
                          type="button"
                          disabled={courses.length <= 3}
                          onClick={() => removeCourseRow(idx)}
                          title="Remove line"
                          className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-3 mt-2 border-t border-slate-100 flex items-center justify-between">
                  <button
                    id="btn-tct-add-row"
                    type="button"
                    onClick={addCourseRow}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Boundary Line</span>
                  </button>
                  <span className="text-[11px] text-slate-400">
                    Tip: Click N/S or E/W to flip quadrant · Enter adds next row
                  </span>
                </div>
              </div>
            )}

            {/* TAB 2: PASTE TECHNICAL DESCRIPTION TEXT */}
            {activeTab === 'paste' && (
              <div className="flex-1 min-h-0 flex flex-col gap-3">
                <textarea
                  id="tct-paste-textarea"
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={`Paste lines directly from a Philippine TCT / OCT, e.g.:\n\n1-2   S. 89 deg. 54' W.,   49.48 m\n2-3   S. 83 deg. 14' W.,   81.59 m\n3-4   N. 29 deg.  6' W.,   51.12 m\n4-5   N. 60 deg  54' E.,   38.46 m\n...\n\nSupports "deg.", "°", minutes ('), seconds ("), and "DUE NORTH/SOUTH/EAST/WEST". Tie lines (BLLM) are skipped automatically.`}
                  className="flex-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-teal-600 p-3 text-xs font-mono leading-relaxed text-slate-800 outline-none resize-none"
                />

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 font-mono">
                    {liveParsedPaste.length > 0
                      ? `Detected ${liveParsedPaste.length} valid boundary ${liveParsedPaste.length === 1 ? 'line' : 'lines'}`
                      : 'Waiting for bearing lines...'}
                  </span>
                  <button
                    id="btn-tct-parse-text"
                    type="button"
                    disabled={liveParsedPaste.length < 3}
                    onClick={handleParsePaste}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>Parse into Table ({liveParsedPaste.length})</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Live SVG Preview & Geodetic Readout */}
          <div className="w-full md:w-80 shrink-0 p-5 bg-slate-50/50 flex flex-col justify-between gap-4 overflow-y-auto">
            <div className="space-y-3.5">
              {/* Mini SVG Lot Preview */}
              <div className="relative rounded-xl border border-slate-200 bg-[#FAFAF8] h-52 overflow-hidden flex items-center justify-center">
                <div className="absolute top-2.5 right-2.5 flex flex-col items-center bg-white/90 border border-slate-200 rounded-md px-1.5 py-1">
                  <span className="text-[9px] font-bold font-mono text-slate-700 leading-none">
                    N
                  </span>
                  <Navigation2 className="w-3 h-3 text-teal-700 fill-teal-700/20" />
                </div>

                {svgPreview ? (
                  <svg
                    viewBox={`${svgPreview.vbX} ${svgPreview.vbY} ${svgPreview.vbW} ${svgPreview.vbH}`}
                    className="w-full h-full p-2"
                    preserveAspectRatio="xMidYMid meet"
                  >
                    <polygon
                      points={svgPreview.polyPoints}
                      fill="rgba(15, 118, 110, 0.10)"
                      stroke="#0F766E"
                      strokeWidth={svgPreview.strokeW}
                      strokeDasharray={`${svgPreview.strokeW * 4} ${svgPreview.strokeW * 1.5} ${svgPreview.strokeW} ${svgPreview.strokeW * 1.5}`}
                    />
                    {traverse.points.map((pt, idx) => (
                      <g key={idx}>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={svgPreview.dotR}
                          fill={idx === 0 ? '#0F766E' : '#FFFFFF'}
                          stroke="#0F766E"
                          strokeWidth={svgPreview.strokeW * 0.85}
                        />
                        <text
                          x={pt.x + svgPreview.dotR * 1.35}
                          y={pt.y - svgPreview.dotR * 0.7}
                          fontSize={svgPreview.fontSize}
                          fontFamily="JetBrains Mono, monospace"
                          fontWeight="700"
                          fill="#0F766E"
                        >
                          {idx + 1}
                        </text>
                      </g>
                    ))}
                  </svg>
                ) : (
                  <span className="text-xs text-slate-400">Add at least 3 lines to preview</span>
                )}
              </div>

              {/* Computed Geodetic Metrics */}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-teal-200 bg-teal-50/70 p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-teal-700">
                    Computed Area
                  </div>
                  <div
                    id="tct-computed-area"
                    className="text-sm font-bold font-mono tabular-nums text-teal-950 mt-0.5"
                  >
                    {traverse.areaSqM.toLocaleString(undefined, {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    })}{' '}
                    m²
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Perimeter
                  </div>
                  <div
                    id="tct-computed-perimeter"
                    className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5"
                  >
                    {traverse.perimeterMeters.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{' '}
                    m
                  </div>
                </div>
              </div>

              {/* Closure Error Check */}
              <div
                className={`rounded-lg border px-3 py-2 flex items-start gap-2 text-xs ${
                  closureGood
                    ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                {closureGood ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div className="leading-snug">
                  <div className="font-semibold">
                    Closure error:{' '}
                    <span id="tct-closure-error" className="font-mono">
                      {traverse.closureErrorMeters.toFixed(2)} m
                    </span>
                  </div>
                  <div className="text-[11px] opacity-80">
                    {traverse.precisionRatio === Infinity
                      ? 'Exact mathematical closure'
                      : closureGood
                        ? `Precision ~1:${traverse.precisionRatio.toLocaleString()} (within survey tolerance)`
                        : 'Large gap — double-check N/S, E/W, or distances for typos'}
                  </div>
                </div>
              </div>

              {/* Options */}
              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyBowditch}
                    onChange={() => setApplyBowditch((v) => !v)}
                    className="h-3.5 w-3.5 accent-teal-700 rounded cursor-pointer"
                  />
                  <span>Auto-close lot (Bowditch adjustment)</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showBearings}
                    onChange={() => setShowBearings((v) => !v)}
                    className="h-3.5 w-3.5 accent-teal-700 rounded cursor-pointer"
                  />
                  <span>Display quadrant bearings on canvas</span>
                </label>
              </div>
            </div>

            {/* Footer Action Buttons */}
            <div className="flex items-center gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2 px-3 rounded-lg text-xs font-semibold text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                id="btn-tct-plot"
                type="button"
                disabled={traverse.points.length < 3}
                onClick={handleSubmit}
                className="flex-[1.5] py-2 px-3 rounded-lg text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-40 shadow-xs transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                {editingLot ? 'Update Lot Boundary' : 'Plot Lot on Canvas'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
