import type { CustomBlockShape, GeneratedBlockSpec } from '../types/floorplan';
import { roundToPrecision } from './geometry';

const STROKE_MAIN = '#475569';
const STROKE_SUBTLE = '#94A3B8';

function clampDim(meters: number): number {
  return roundToPrecision(Math.max(0.35, Math.min(8.0, meters)), 2);
}

function toMeters(value: number, unitRaw?: string): number {
  const unit = (unitRaw ?? 'm').toLowerCase();
  if (unit === 'cm') return value / 100;
  if (unit === 'mm') return value / 1000;
  if (unit === 'ft' || unit === 'feet' || unit === "'") return value * 0.3048;
  return value;
}

/**
 * Extracts explicit W x H (or single dimension) from natural language prompts,
 * supporting m, cm, mm, and ft (e.g. "2.4x0.9m", "180cm x 60cm", "6ft by 3ft", "1.5m").
 */
function parsePromptDimensions(prompt: string): { width?: number; height?: number } {
  const pairMatch = prompt.match(
    /(\d+(?:\.\d+)?)\s*(cm|mm|ft|feet|m)?\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)\s*(cm|mm|ft|feet|m)?\b/i
  );
  if (pairMatch) {
    const unitB = pairMatch[4] ?? pairMatch[2] ?? 'm';
    const unitA = pairMatch[2] ?? unitB;
    const w = toMeters(parseFloat(pairMatch[1]), unitA);
    const h = toMeters(parseFloat(pairMatch[3]), unitB);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return { width: clampDim(w), height: clampDim(h) };
    }
  }

  const singleMatch = prompt.match(/\b(\d+(?:\.\d+)?)\s*(cm|mm|ft|feet|m)\b/i);
  if (singleMatch) {
    const val = toMeters(parseFloat(singleMatch[1]), singleMatch[2]);
    if (Number.isFinite(val) && val > 0) {
      return { width: clampDim(val) };
    }
  }

  return {};
}

function parsePromptCount(prompt: string, keywords: string[], fallback: number, min = 1, max = 12): number {
  const kwPattern = keywords.join('|');
  const re = new RegExp(`\\b(\\d{1,2})\\s*(?:-|\\s)*(?:${kwPattern})\\b`, 'i');
  const m = prompt.match(re);
  if (m) {
    const n = parseInt(m[1], 10);
    if (Number.isFinite(n)) return Math.max(min, Math.min(max, n));
  }
  return fallback;
}

function cleanLabelFromPrompt(prompt: string, fallback: string): string {
  const stripped = prompt
    .replace(
      /\b\d+(?:\.\d+)?\s*(?:cm|mm|ft|feet|m)?\s*(?:x|×|by)\s*\d+(?:\.\d+)?\s*(?:cm|mm|ft|feet|m)?\b/gi,
      ''
    )
    .replace(/\b\d+(?:\.\d+)?\s*(?:cm|mm|ft|feet|m)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!stripped) return fallback;
  const titled = stripped
    .split(' ')
    .map((word) =>
      word
        .split('-')
        .map((part) =>
          part.length === 0
            ? ''
            : part.length <= 2 && /^[a-z]+$/i.test(part)
              ? part.toUpperCase()
              : part.charAt(0).toUpperCase() + part.slice(1)
        )
        .join('-')
    )
    .join(' ');
  return titled.length > 26 ? `${titled.slice(0, 24).trim()}…` : titled;
}

function buildKitchenIslandShapes(stoolCount: number): CustomBlockShape[] {
  const shapes: CustomBlockShape[] = [
    // Counter slab (upper 72%)
    { kind: 'rect', x: 0.02, y: 0.04, w: 0.96, h: 0.68, fill: '#F8FAFC', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 4 },
    // Cabinet base inset line
    { kind: 'rect', x: 0.05, y: 0.08, w: 0.9, h: 0.44, fill: '#F1F5F9', stroke: STROKE_SUBTLE, strokeWidth: 0.9, cornerRadius: 2 },
    // Breakfast overhang seam
    { kind: 'line', points: [0.02, 0.56, 0.98, 0.56], stroke: STROKE_SUBTLE, strokeWidth: 1, dash: [4, 3] },
  ];

  // Bar stools along front edge
  const count = Math.max(1, Math.min(6, stoolCount));
  for (let i = 0; i < count; i++) {
    const cx = (i + 0.5) / count;
    shapes.push({
      kind: 'circle',
      cx: 0.1 + cx * 0.8,
      cy: 0.85,
      r: 0.11,
      fill: '#FFFFFF',
      stroke: STROKE_MAIN,
      strokeWidth: 1.3,
    });
    shapes.push({
      kind: 'circle',
      cx: 0.1 + cx * 0.8,
      cy: 0.85,
      r: 0.05,
      fill: '#E2E8F0',
      stroke: STROKE_SUBTLE,
      strokeWidth: 0.8,
    });
  }
  return shapes;
}

function buildLShapedKitchenShapes(): CustomBlockShape[] {
  return [
    // Top counter wing
    { kind: 'rect', x: 0.02, y: 0.02, w: 0.96, h: 0.3, fill: '#F8FAFC', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 3 },
    // Left counter wing
    { kind: 'rect', x: 0.02, y: 0.3, w: 0.3, h: 0.68, fill: '#F8FAFC', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 3 },
    // Seamless corner bridge fill
    { kind: 'rect', x: 0.03, y: 0.27, w: 0.28, h: 0.08, fill: '#F8FAFC', stroke: 'transparent', strokeWidth: 0 },
    // Backsplash lines
    { kind: 'line', points: [0.05, 0.06, 0.96, 0.06], stroke: STROKE_SUBTLE, strokeWidth: 1 },
    { kind: 'line', points: [0.06, 0.06, 0.06, 0.96], stroke: STROKE_SUBTLE, strokeWidth: 1 },
    // Sink basin on top right
    { kind: 'rect', x: 0.56, y: 0.09, w: 0.16, h: 0.18, fill: '#FFFFFF', stroke: STROKE_MAIN, strokeWidth: 1.1, cornerRadius: 3 },
    { kind: 'rect', x: 0.74, y: 0.09, w: 0.16, h: 0.18, fill: '#FFFFFF', stroke: STROKE_MAIN, strokeWidth: 1.1, cornerRadius: 3 },
    { kind: 'circle', cx: 0.64, cy: 0.18, r: 0.018, fill: '#CBD5E1', stroke: STROKE_MAIN, strokeWidth: 0.9 },
    { kind: 'circle', cx: 0.82, cy: 0.18, r: 0.018, fill: '#CBD5E1', stroke: STROKE_MAIN, strokeWidth: 0.9 },
    // 4-Burner cooktop on left wing
    { kind: 'rect', x: 0.08, y: 0.52, w: 0.2, h: 0.28, fill: '#F1F5F9', stroke: STROKE_MAIN, strokeWidth: 1.1, cornerRadius: 2 },
    { kind: 'circle', cx: 0.14, cy: 0.6, r: 0.032, fill: '#FFFFFF', stroke: STROKE_MAIN, strokeWidth: 1.1 },
    { kind: 'circle', cx: 0.22, cy: 0.6, r: 0.026, fill: '#FFFFFF', stroke: STROKE_MAIN, strokeWidth: 1.1 },
    { kind: 'circle', cx: 0.14, cy: 0.72, r: 0.026, fill: '#FFFFFF', stroke: STROKE_MAIN, strokeWidth: 1.1 },
    { kind: 'circle', cx: 0.22, cy: 0.72, r: 0.032, fill: '#FFFFFF', stroke: STROKE_MAIN, strokeWidth: 1.1 },
  ];
}

function buildKitchenetteShapes(): CustomBlockShape[] {
  return [
    { kind: 'rect', x: 0.01, y: 0.04, w: 0.98, h: 0.92, fill: '#F8FAFC', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 3 },
    { kind: 'line', points: [0.02, 0.12, 0.98, 0.12], stroke: STROKE_SUBTLE, strokeWidth: 1 },
    // Sink on left
    { kind: 'rect', x: 0.07, y: 0.2, w: 0.24, h: 0.64, fill: '#FFFFFF', stroke: STROKE_MAIN, strokeWidth: 1.2, cornerRadius: 4 },
    { kind: 'circle', cx: 0.19, cy: 0.52, r: 0.06, fill: '#CBD5E1', stroke: STROKE_MAIN, strokeWidth: 1 },
    { kind: 'line', points: [0.19, 0.14, 0.19, 0.28], stroke: STROKE_MAIN, strokeWidth: 1.6 },
    // Prep seam
    { kind: 'line', points: [0.38, 0.12, 0.38, 0.96], stroke: STROKE_SUBTLE, strokeWidth: 0.9, dash: [3, 3] },
    // 2-burner induction on right
    { kind: 'rect', x: 0.66, y: 0.18, w: 0.27, h: 0.68, fill: '#F1F5F9', stroke: STROKE_MAIN, strokeWidth: 1.1, cornerRadius: 3 },
    { kind: 'circle', cx: 0.74, cy: 0.52, r: 0.13, fill: '#FFFFFF', stroke: STROKE_MAIN, strokeWidth: 1.2 },
    { kind: 'circle', cx: 0.86, cy: 0.52, r: 0.11, fill: '#FFFFFF', stroke: STROKE_MAIN, strokeWidth: 1.2 },
  ];
}

function buildRoundDiningShapes(chairCount: number): CustomBlockShape[] {
  const shapes: CustomBlockShape[] = [];
  const count = Math.max(2, Math.min(8, chairCount));
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    const cx = 0.5 + Math.cos(angle) * 0.4;
    const cy = 0.5 + Math.sin(angle) * 0.4;
    shapes.push({
      kind: 'circle',
      cx,
      cy,
      r: 0.085,
      fill: '#FFFFFF',
      stroke: STROKE_SUBTLE,
      strokeWidth: 1.2,
    });
  }
  shapes.push(
    { kind: 'circle', cx: 0.5, cy: 0.5, r: 0.35, fill: '#FAF6F0', stroke: STROKE_MAIN, strokeWidth: 1.6 },
    { kind: 'circle', cx: 0.5, cy: 0.5, r: 0.3, fill: 'transparent', stroke: STROKE_SUBTLE, strokeWidth: 0.8 }
  );
  return shapes;
}

function buildRectDiningShapes(chairCount: number): CustomBlockShape[] {
  const shapes: CustomBlockShape[] = [];
  const hasEnds = chairCount >= 6;
  const sideChairs = Math.max(1, Math.min(5, Math.ceil((hasEnds ? chairCount - 2 : chairCount) / 2)));

  // Top & bottom tucked chairs
  for (let i = 0; i < sideChairs; i++) {
    const cx = 0.18 + ((i + 0.5) / sideChairs) * 0.64;
    const cw = Math.min(0.16, 0.54 / sideChairs);
    shapes.push(
      { kind: 'rect', x: cx - cw / 2, y: 0.02, w: cw, h: 0.15, fill: '#FFFFFF', stroke: STROKE_SUBTLE, strokeWidth: 1.1, cornerRadius: 3 },
      { kind: 'rect', x: cx - cw / 2, y: 0.83, w: cw, h: 0.15, fill: '#FFFFFF', stroke: STROKE_SUBTLE, strokeWidth: 1.1, cornerRadius: 3 }
    );
  }
  // Head & foot chairs for 6+ seater sets
  if (hasEnds) {
    shapes.push(
      { kind: 'rect', x: 0.02, y: 0.36, w: 0.1, h: 0.28, fill: '#FFFFFF', stroke: STROKE_SUBTLE, strokeWidth: 1.1, cornerRadius: 3 },
      { kind: 'rect', x: 0.88, y: 0.36, w: 0.1, h: 0.28, fill: '#FFFFFF', stroke: STROKE_SUBTLE, strokeWidth: 1.1, cornerRadius: 3 }
    );
  }
  // Tabletop
  shapes.push(
    { kind: 'rect', x: 0.12, y: 0.16, w: 0.76, h: 0.68, fill: '#FAF6F0', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 4 },
    { kind: 'rect', x: 0.16, y: 0.21, w: 0.68, h: 0.58, fill: 'transparent', stroke: STROKE_SUBTLE, strokeWidth: 0.8, cornerRadius: 2 }
  );
  return shapes;
}

function buildToiletShapes(): CustomBlockShape[] {
  return [
    // Cistern / tank
    { kind: 'rect', x: 0.14, y: 0.04, w: 0.72, h: 0.26, fill: '#F1F5F9', stroke: STROKE_MAIN, strokeWidth: 1.5, cornerRadius: 4 },
    // Flush button
    { kind: 'circle', cx: 0.5, cy: 0.17, r: 0.06, fill: '#FFFFFF', stroke: STROKE_SUBTLE, strokeWidth: 1 },
    // Bowl outer
    { kind: 'rect', x: 0.18, y: 0.28, w: 0.64, h: 0.68, fill: '#FFFFFF', stroke: STROKE_MAIN, strokeWidth: 1.5, cornerRadius: 18 },
    // Bowl inner rim
    { kind: 'rect', x: 0.28, y: 0.38, w: 0.44, h: 0.48, fill: '#F8FAFC', stroke: STROKE_SUBTLE, strokeWidth: 1, cornerRadius: 14 },
  ];
}

function buildShowerShapes(): CustomBlockShape[] {
  return [
    { kind: 'rect', x: 0.03, y: 0.03, w: 0.94, h: 0.94, fill: '#F8FAFC', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 4 },
    { kind: 'rect', x: 0.08, y: 0.08, w: 0.84, h: 0.84, fill: '#FFFFFF', stroke: STROKE_SUBTLE, strokeWidth: 1, cornerRadius: 2 },
    // Floor drain slope lines
    { kind: 'line', points: [0.08, 0.08, 0.92, 0.92], stroke: STROKE_SUBTLE, strokeWidth: 0.9, dash: [4, 4] },
    { kind: 'line', points: [0.92, 0.08, 0.08, 0.92], stroke: STROKE_SUBTLE, strokeWidth: 0.9, dash: [4, 4] },
    // Center drain
    { kind: 'circle', cx: 0.5, cy: 0.5, r: 0.06, fill: '#E2E8F0', stroke: STROKE_MAIN, strokeWidth: 1.2 },
    // Showerhead icon at top wall
    { kind: 'circle', cx: 0.5, cy: 0.16, r: 0.045, fill: '#CBD5E1', stroke: STROKE_MAIN, strokeWidth: 1.1 },
  ];
}

function buildBathtubShapes(): CustomBlockShape[] {
  return [
    { kind: 'rect', x: 0.02, y: 0.04, w: 0.96, h: 0.92, fill: '#F8FAFC', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 6 },
    { kind: 'rect', x: 0.08, y: 0.12, w: 0.84, h: 0.76, fill: '#FFFFFF', stroke: STROKE_MAIN, strokeWidth: 1.2, cornerRadius: 16 },
    { kind: 'circle', cx: 0.82, cy: 0.5, r: 0.06, fill: '#CBD5E1', stroke: STROKE_MAIN, strokeWidth: 1.1 },
    { kind: 'line', points: [0.92, 0.5, 0.85, 0.5], stroke: STROKE_MAIN, strokeWidth: 2 },
  ];
}

function buildVanitySinkShapes(): CustomBlockShape[] {
  return [
    { kind: 'rect', x: 0.02, y: 0.05, w: 0.96, h: 0.9, fill: '#F8FAFC', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 3 },
    { kind: 'rect', x: 0.2, y: 0.2, w: 0.6, h: 0.62, fill: '#FFFFFF', stroke: STROKE_MAIN, strokeWidth: 1.2, cornerRadius: 14 },
    { kind: 'circle', cx: 0.5, cy: 0.5, r: 0.07, fill: '#CBD5E1', stroke: STROKE_MAIN, strokeWidth: 1 },
    { kind: 'line', points: [0.5, 0.1, 0.5, 0.28], stroke: STROKE_MAIN, strokeWidth: 1.8 },
  ];
}

function buildWasherShapes(): CustomBlockShape[] {
  return [
    { kind: 'rect', x: 0.03, y: 0.03, w: 0.94, h: 0.94, fill: '#F8FAFC', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 4 },
    { kind: 'line', points: [0.03, 0.22, 0.97, 0.22], stroke: STROKE_MAIN, strokeWidth: 1.2 },
    { kind: 'circle', cx: 0.5, cy: 0.6, r: 0.27, fill: '#FFFFFF', stroke: STROKE_MAIN, strokeWidth: 1.3 },
    { kind: 'circle', cx: 0.5, cy: 0.6, r: 0.18, fill: '#F1F5F9', stroke: STROKE_SUBTLE, strokeWidth: 0.9 },
    { kind: 'circle', cx: 0.22, cy: 0.125, r: 0.04, fill: '#CBD5E1', stroke: STROKE_MAIN, strokeWidth: 0.9 },
  ];
}

function buildSectionalSofaShapes(): CustomBlockShape[] {
  return [
    // Main horizontal back wing
    { kind: 'rect', x: 0.02, y: 0.02, w: 0.96, h: 0.42, fill: '#F4F5F7', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 6 },
    // Chaise / L wing on right
    { kind: 'rect', x: 0.6, y: 0.36, w: 0.38, h: 0.62, fill: '#F4F5F7', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 6 },
    // Seamless corner bridge
    { kind: 'rect', x: 0.62, y: 0.34, w: 0.34, h: 0.12, fill: '#F4F5F7', stroke: 'transparent', strokeWidth: 0 },
    // Top backrest
    { kind: 'rect', x: 0.02, y: 0.02, w: 0.96, h: 0.13, fill: '#E2E8F0', stroke: STROKE_MAIN, strokeWidth: 1.2, cornerRadius: 4 },
    // Right backrest
    { kind: 'rect', x: 0.85, y: 0.14, w: 0.13, h: 0.84, fill: '#E2E8F0', stroke: STROKE_MAIN, strokeWidth: 1.2, cornerRadius: 4 },
    // Cushion seams
    { kind: 'line', points: [0.32, 0.15, 0.32, 0.44], stroke: STROKE_SUBTLE, strokeWidth: 1.1 },
    { kind: 'line', points: [0.6, 0.15, 0.6, 0.44], stroke: STROKE_SUBTLE, strokeWidth: 1.1 },
    { kind: 'line', points: [0.6, 0.66, 0.85, 0.66], stroke: STROKE_SUBTLE, strokeWidth: 1.1 },
  ];
}

function buildDeskShapes(): CustomBlockShape[] {
  return [
    // Desk surface
    { kind: 'rect', x: 0.02, y: 0.04, w: 0.96, h: 0.62, fill: '#FAF6F0', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 4 },
    // Monitor & keyboard
    { kind: 'rect', x: 0.3, y: 0.12, w: 0.4, h: 0.08, fill: '#334155', stroke: '#1E293B', strokeWidth: 1, cornerRadius: 2 },
    { kind: 'rect', x: 0.35, y: 0.32, w: 0.3, h: 0.14, fill: '#FFFFFF', stroke: STROKE_SUBTLE, strokeWidth: 1, cornerRadius: 2 },
    // Swivel chair tucked at front
    { kind: 'circle', cx: 0.5, cy: 0.82, r: 0.16, fill: '#F1F5F9', stroke: STROKE_MAIN, strokeWidth: 1.3 },
    { kind: 'rect', x: 0.34, y: 0.88, w: 0.32, h: 0.09, fill: '#CBD5E1', stroke: STROKE_MAIN, strokeWidth: 1.1, cornerRadius: 4 },
  ];
}

function buildWardrobeShapes(): CustomBlockShape[] {
  return [
    { kind: 'rect', x: 0.02, y: 0.05, w: 0.96, h: 0.9, fill: '#F8FAFC', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 3 },
    // Hanger rail
    { kind: 'line', points: [0.06, 0.48, 0.94, 0.48], stroke: STROKE_SUBTLE, strokeWidth: 1.2, dash: [5, 3] },
    // Architectural clothes hanger ticks
    { kind: 'line', points: [0.16, 0.25, 0.2, 0.72], stroke: STROKE_SUBTLE, strokeWidth: 1 },
    { kind: 'line', points: [0.3, 0.25, 0.26, 0.72], stroke: STROKE_SUBTLE, strokeWidth: 1 },
    { kind: 'line', points: [0.46, 0.25, 0.5, 0.72], stroke: STROKE_SUBTLE, strokeWidth: 1 },
    { kind: 'line', points: [0.64, 0.25, 0.6, 0.72], stroke: STROKE_SUBTLE, strokeWidth: 1 },
    { kind: 'line', points: [0.8, 0.25, 0.84, 0.72], stroke: STROKE_SUBTLE, strokeWidth: 1 },
    // Sliding door split
    { kind: 'line', points: [0.5, 0.88, 0.5, 0.95], stroke: STROKE_MAIN, strokeWidth: 1.4 },
  ];
}

function buildTvConsoleShapes(): CustomBlockShape[] {
  return [
    { kind: 'rect', x: 0.02, y: 0.14, w: 0.96, h: 0.8, fill: '#FAF6F0', stroke: STROKE_MAIN, strokeWidth: 1.5, cornerRadius: 4 },
    // Flatscreen TV bar
    { kind: 'rect', x: 0.14, y: 0.26, w: 0.72, h: 0.16, fill: '#1E293B', stroke: '#0F172A', strokeWidth: 1, cornerRadius: 2 },
    // Media cabinet dividers
    { kind: 'line', points: [0.34, 0.54, 0.34, 0.92], stroke: STROKE_SUBTLE, strokeWidth: 0.9 },
    { kind: 'line', points: [0.66, 0.54, 0.66, 0.92], stroke: STROKE_SUBTLE, strokeWidth: 0.9 },
  ];
}

function buildStairsShapes(steps: number): CustomBlockShape[] {
  const count = Math.max(4, Math.min(20, steps));
  const shapes: CustomBlockShape[] = [
    { kind: 'rect', x: 0.01, y: 0.02, w: 0.98, h: 0.96, fill: '#F8FAFC', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 2 },
  ];
  for (let i = 1; i < count; i++) {
    const x = 0.01 + (i / count) * 0.98;
    shapes.push({ kind: 'line', points: [x, 0.02, x, 0.98], stroke: STROKE_SUBTLE, strokeWidth: 1 });
  }
  // Center direction arrow
  shapes.push(
    { kind: 'line', points: [0.08, 0.5, 0.9, 0.5], stroke: STROKE_MAIN, strokeWidth: 1.4 },
    { kind: 'line', points: [0.83, 0.38, 0.9, 0.5, 0.83, 0.62], stroke: STROKE_MAIN, strokeWidth: 1.4 }
  );
  return shapes;
}

function buildCarShapes(): CustomBlockShape[] {
  return [
    // Main car body
    { kind: 'rect', x: 0.04, y: 0.12, w: 0.92, h: 0.76, fill: '#F8FAFC', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 16 },
    // Cabin roof
    { kind: 'rect', x: 0.28, y: 0.2, w: 0.44, h: 0.6, fill: '#EFF6FF', stroke: STROKE_MAIN, strokeWidth: 1.2, cornerRadius: 8 },
    // Front & rear windshields
    { kind: 'line', points: [0.72, 0.22, 0.82, 0.26, 0.82, 0.74, 0.72, 0.78], stroke: STROKE_SUBTLE, strokeWidth: 1.1 },
    { kind: 'line', points: [0.28, 0.22, 0.18, 0.26, 0.18, 0.74, 0.28, 0.78], stroke: STROKE_SUBTLE, strokeWidth: 1.1 },
    // Side mirrors
    { kind: 'rect', x: 0.68, y: 0.05, w: 0.06, h: 0.07, fill: '#E2E8F0', stroke: STROKE_MAIN, strokeWidth: 1, cornerRadius: 2 },
    { kind: 'rect', x: 0.68, y: 0.88, w: 0.06, h: 0.07, fill: '#E2E8F0', stroke: STROKE_MAIN, strokeWidth: 1, cornerRadius: 2 },
  ];
}

function buildGenericBlockShapes(isRound: boolean): CustomBlockShape[] {
  if (isRound) {
    return [
      { kind: 'circle', cx: 0.5, cy: 0.5, r: 0.47, fill: '#F8FAFC', stroke: STROKE_MAIN, strokeWidth: 1.6 },
      { kind: 'circle', cx: 0.5, cy: 0.5, r: 0.39, fill: 'transparent', stroke: STROKE_SUBTLE, strokeWidth: 0.9, },
    ];
  }
  return [
    { kind: 'rect', x: 0.02, y: 0.03, w: 0.96, h: 0.94, fill: '#F8FAFC', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 4 },
    { kind: 'rect', x: 0.08, y: 0.1, w: 0.84, h: 0.8, fill: 'transparent', stroke: STROKE_SUBTLE, strokeWidth: 0.9, cornerRadius: 2, dash: [4, 3] },
  ];
}

/**
 * Generates a ready-to-place architectural 2D furniture or fixture block from a natural-language
 * description (e.g. "L-shaped kitchen counter 2.5x2m", "kitchen island with 3 stools", "6 seat dining", "toilet").
 */
export function generateBlockFromPrompt(rawPrompt: string): GeneratedBlockSpec {
  const prompt = rawPrompt.trim();
  const lower = prompt.toLowerCase();
  const dims = parsePromptDimensions(prompt);
  const isRound = /\b(round|circular|circle|oval)\b/.test(lower);
  const isLShaped = /\b(l-shaped|l shaped|l-shape|l shape|corner)\b/.test(lower);

  // 1. L-Shaped Kitchen Counter
  if (isLShaped && /\b(kitchen|counter|cabinet|countertop)\b/.test(lower)) {
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'L-Shaped Kitchen'),
      width: dims.width ?? 2.4,
      height: dims.height ?? (dims.width ? clampDim(dims.width * 0.85) : 2.0),
      prompt,
      customShapes: buildLShapedKitchenShapes(),
    };
  }

  // 2. Kitchen Island / Breakfast Bar with Stools
  if (/\b(island|breakfast bar|bar counter|bar stool)\b/.test(lower)) {
    const stools = parsePromptCount(lower, ['stool', 'stools', 'seat', 'seats', 'chair', 'chairs'], 3, 1, 6);
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'Kitchen Island'),
      width: dims.width ?? Math.max(1.8, roundToPrecision(stools * 0.65, 2)),
      height: dims.height ?? 1.0,
      prompt,
      customShapes: buildKitchenIslandShapes(stools),
    };
  }

  // 3. Kitchenette (all-in-one sink + stove counter)
  if (/\b(kitchenette|pantry counter|mini kitchen)\b/.test(lower)) {
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'Kitchenette'),
      width: dims.width ?? 2.0,
      height: dims.height ?? 0.65,
      prompt,
      customShapes: buildKitchenetteShapes(),
    };
  }

  // 4. Kitchen Sink / Dishwasher
  if (/\b(dishwasher)\b/.test(lower)) {
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'Dishwasher'),
      width: dims.width ?? 0.6,
      height: dims.height ?? 0.6,
      prompt,
      customShapes: [
        { kind: 'rect', x: 0.03, y: 0.04, w: 0.94, h: 0.92, fill: '#F8FAFC', stroke: STROKE_MAIN, strokeWidth: 1.6, cornerRadius: 3 },
        { kind: 'line', points: [0.05, 0.84, 0.95, 0.84], stroke: STROKE_MAIN, strokeWidth: 1.3 },
        { kind: 'line', points: [0.08, 0.14, 0.92, 0.78], stroke: STROKE_SUBTLE, strokeWidth: 0.9, dash: [4, 3] },
        { kind: 'line', points: [0.92, 0.14, 0.08, 0.78], stroke: STROKE_SUBTLE, strokeWidth: 0.9, dash: [4, 3] },
      ],
    };
  }
  if (/\b(kitchen sink|double sink|single sink|sink)\b/.test(lower) && !/\b(bathroom|vanity|lavatory)\b/.test(lower)) {
    const isSingle = /\bsingle\b/.test(lower);
    return {
      kind: 'sink',
      label: cleanLabelFromPrompt(prompt, isSingle ? 'Single Sink' : 'Kitchen Sink'),
      width: dims.width ?? (isSingle ? 0.75 : 1.1),
      height: dims.height ?? 0.6,
      prompt,
    };
  }

  // 5. Stove / Range / Cooktop / Oven
  if (/\b(stove|range|cooktop|burner|oven|induction|gas)\b/.test(lower)) {
    const burners = parsePromptCount(lower, ['burner', 'burners', 'hob', 'hobs'], 4, 2, 6);
    const defaultW = burners <= 2 ? 0.55 : burners >= 6 ? 0.95 : 0.75;
    return {
      kind: 'stove',
      label: cleanLabelFromPrompt(prompt, `${burners}-Burner Range`),
      width: dims.width ?? defaultW,
      height: dims.height ?? 0.65,
      prompt,
    };
  }

  // 6. Refrigerator / Fridge / Ref / Freezer
  if (/\b(fridge|refrigerator|freezer|ref)\b/.test(lower)) {
    const isDouble = /\b(double|french|side by side|side-by-side)\b/.test(lower);
    return {
      kind: 'fridge',
      label: cleanLabelFromPrompt(prompt, isDouble ? 'Double Fridge' : 'Refrigerator'),
      width: dims.width ?? (isDouble ? 0.95 : 0.8),
      height: dims.height ?? 0.75,
      prompt,
    };
  }

  // 7. Kitchen Counter / Pantry / Cabinet
  if (/\b(counter|countertop|kitchen cabinet|pantry|base cabinet)\b/.test(lower)) {
    return {
      kind: 'counter',
      label: cleanLabelFromPrompt(prompt, 'Kitchen Counter'),
      width: dims.width ?? 1.8,
      height: dims.height ?? 0.65,
      prompt,
    };
  }

  // 8. Round Dining / Coffee Table
  if (isRound && /\b(table|dining|coffee)\b/.test(lower)) {
    const isCoffee = /\bcoffee\b/.test(lower);
    const diameter = dims.width ?? (isCoffee ? 0.9 : 1.3);
    const chairs = isCoffee
      ? 0
      : parsePromptCount(lower, ['seat', 'seater', 'seats', 'chair', 'chairs'], 4, 2, 8);
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, isCoffee ? 'Round Coffee Table' : 'Round Dining'),
      width: diameter,
      height: dims.height ?? diameter,
      prompt,
      customShapes: isCoffee ? buildGenericBlockShapes(true) : buildRoundDiningShapes(chairs),
    };
  }

  // 9. Dining Table (with custom chair count)
  if (/\b(dining|seater|seats|conference)\b/.test(lower)) {
    const chairs = parsePromptCount(lower, ['seat', 'seater', 'seats', 'chair', 'chairs'], 6, 2, 10);
    const defaultW = chairs <= 4 ? 1.5 : chairs <= 6 ? 1.9 : 2.4;
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, `${chairs}-Seat Dining`),
      width: dims.width ?? defaultW,
      height: dims.height ?? 1.2,
      prompt,
      customShapes: buildRectDiningShapes(chairs),
    };
  }

  // 10. Bathroom & Laundry Fixtures
  if (/\b(toilet|wc|water closet|commode|cr)\b/.test(lower)) {
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'Toilet'),
      width: dims.width ?? 0.5,
      height: dims.height ?? 0.72,
      prompt,
      customShapes: buildToiletShapes(),
    };
  }
  if (/\b(shower)\b/.test(lower)) {
    const size = dims.width ?? 1.0;
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'Shower'),
      width: size,
      height: dims.height ?? size,
      prompt,
      customShapes: buildShowerShapes(),
    };
  }
  if (/\b(bathtub|bath tub|tub|jacuzzi)\b/.test(lower)) {
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'Bathtub'),
      width: dims.width ?? 1.7,
      height: dims.height ?? 0.8,
      prompt,
      customShapes: buildBathtubShapes(),
    };
  }
  if (/\b(lavatory|vanity|bathroom sink|hand basin|basin)\b/.test(lower)) {
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'Vanity Sink'),
      width: dims.width ?? 0.8,
      height: dims.height ?? 0.55,
      prompt,
      customShapes: buildVanitySinkShapes(),
    };
  }
  if (/\b(washer|washing machine|laundry|dryer)\b/.test(lower)) {
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'Washer'),
      width: dims.width ?? 0.65,
      height: dims.height ?? 0.65,
      prompt,
      customShapes: buildWasherShapes(),
    };
  }

  // 11. Living, Bedroom, Office
  if ((isLShaped || /\bsectional\b/.test(lower)) && /\b(sofa|couch|sectional)\b/.test(lower)) {
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'Sectional Sofa'),
      width: dims.width ?? 2.6,
      height: dims.height ?? 2.0,
      prompt,
      customShapes: buildSectionalSofaShapes(),
    };
  }
  if (/\b(sofa|couch|loveseat|armchair|settee)\b/.test(lower)) {
    const isArmchair = /\barmchair\b/.test(lower);
    const isLoveseat = /\bloveseat\b/.test(lower);
    return {
      kind: 'sofa',
      label: cleanLabelFromPrompt(prompt, isArmchair ? 'Armchair' : isLoveseat ? 'Loveseat' : 'Sofa'),
      width: dims.width ?? (isArmchair ? 1.0 : isLoveseat ? 1.6 : 2.2),
      height: dims.height ?? 0.95,
      prompt,
    };
  }
  if (/\b(bed|king|queen|twin|bunk|mattress)\b/.test(lower)) {
    const isKing = /\bking\b/.test(lower);
    const isSingle = /\b(single|twin|bunk)\b/.test(lower);
    return {
      kind: 'bed',
      label: cleanLabelFromPrompt(prompt, isKing ? 'King Bed' : isSingle ? 'Single Bed' : 'Queen Bed'),
      width: dims.width ?? (isKing ? 2.0 : isSingle ? 1.0 : 1.6),
      height: dims.height ?? (isKing ? 2.1 : 2.0),
      prompt,
    };
  }
  if (/\b(desk|study|workstation|office table)\b/.test(lower)) {
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'Study Desk'),
      width: dims.width ?? 1.4,
      height: dims.height ?? 1.0,
      prompt,
      customShapes: buildDeskShapes(),
    };
  }
  if (/\b(wardrobe|closet|dresser|cabinet|storage)\b/.test(lower)) {
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'Wardrobe'),
      width: dims.width ?? 1.8,
      height: dims.height ?? 0.6,
      prompt,
      customShapes: buildWardrobeShapes(),
    };
  }
  if (/\b(tv|television|media|entertainment)\b/.test(lower)) {
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'TV Console'),
      width: dims.width ?? 1.8,
      height: dims.height ?? 0.5,
      prompt,
      customShapes: buildTvConsoleShapes(),
    };
  }
  if (/\b(table)\b/.test(lower)) {
    return {
      kind: 'table',
      label: cleanLabelFromPrompt(prompt, 'Table'),
      width: dims.width ?? 1.6,
      height: dims.height ?? 1.0,
      prompt,
    };
  }

  // 12. Stairs, Car, Pool
  if (/\b(stair|stairs|staircase|steps)\b/.test(lower)) {
    const steps = parsePromptCount(lower, ['step', 'steps', 'tread', 'treads'], 10, 4, 20);
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'Stairs'),
      width: dims.width ?? 3.0,
      height: dims.height ?? 1.2,
      prompt,
      customShapes: buildStairsShapes(steps),
    };
  }
  if (/\b(car|suv|vehicle|sedan|garage|parking|carport)\b/.test(lower)) {
    return {
      kind: 'custom',
      label: cleanLabelFromPrompt(prompt, 'Car / Parking'),
      width: dims.width ?? 4.5,
      height: dims.height ?? 1.9,
      prompt,
      customShapes: buildCarShapes(),
    };
  }

  // 13. Fallback: custom labeled architectural block with exact requested dimensions
  return {
    kind: 'custom',
    label: cleanLabelFromPrompt(prompt, 'Custom Block'),
    width: dims.width ?? 1.4,
    height: dims.height ?? (isRound && dims.width ? dims.width : 0.8),
    prompt,
    customShapes: buildGenericBlockShapes(isRound),
  };
}
