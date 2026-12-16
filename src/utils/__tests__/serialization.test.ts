import { describe, expect, it } from 'vitest';
import { SAMPLE_FLOOR_PLAN, SAMPLE_PLAN_NAME } from '../../data/samplePlan';
import { parseAndValidateFloorPlan, serializeFloorPlan } from '../serialization';

describe('floor plan JSON serialization', () => {
  it('round-trips a valid floor plan document', () => {
    const json = serializeFloorPlan(SAMPLE_PLAN_NAME, SAMPLE_FLOOR_PLAN);
    const parsed = parseAndValidateFloorPlan(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.doc.name).toBe(SAMPLE_PLAN_NAME);
      expect(parsed.doc.gridCellMeters).toBe(0.5);
      expect(parsed.doc.items).toHaveLength(SAMPLE_FLOOR_PLAN.length);
    }
  });

  it('rejects malformed JSON and invalid item schemas', () => {
    expect(parseAndValidateFloorPlan('{ bad json').ok).toBe(false);
    expect(parseAndValidateFloorPlan(JSON.stringify({ version: 2, items: [] })).ok).toBe(false);
    expect(
      parseAndValidateFloorPlan(
        JSON.stringify({
          version: 1,
          name: 'Broken',
          items: [{ id: 'w1', type: 'wall', x1: 'bad', y1: 0, x2: 1, y2: 1, thickness: 0.15 }],
        })
      ).ok
    ).toBe(false);
  });

  it('validates and round-trips lot-boundary items', () => {
    const json = serializeFloorPlan('Site Plan', [
      {
        id: 'lot_1',
        type: 'lot-boundary',
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
          { x: 10, y: 8 },
          { x: 0, y: 8 },
        ],
        label: 'Parcel A',
        showEdgeLengths: true,
        showArea: true,
      },
    ]);
    const parsed = parseAndValidateFloorPlan(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.doc.items[0].type).toBe('lot-boundary');
    }

    const tooFewPoints = parseAndValidateFloorPlan(
      JSON.stringify({
        version: 1,
        name: 'Bad Lot',
        items: [
          {
            id: 'lot_bad',
            type: 'lot-boundary',
            points: [
              { x: 0, y: 0 },
              { x: 5, y: 0 },
            ],
            label: 'Invalid',
            showEdgeLengths: true,
            showArea: true,
          },
        ],
      })
    );
    expect(tooFewPoints.ok).toBe(false);
  });
});
