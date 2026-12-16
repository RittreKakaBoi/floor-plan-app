import { describe, expect, it } from 'vitest';
import {
  bearingToDelta,
  computeTraverse,
  formatQuadrantBearing,
  parsePhilippineTechnicalDescription,
  polygonToBearingCourses,
  SAMPLE_PH_TCT_TEXT,
} from '../bearings';

describe('Philippine TCT bearing utilities', () => {
  it('converts quadrant bearings to canvas deltas (North = -Y, East = +X)', () => {
    const dueNorth = bearingToDelta({ ns: 'N', deg: 0, min: 0, sec: 0, ew: 'E', distance: 10 });
    expect(dueNorth.x).toBeCloseTo(0, 5);
    expect(dueNorth.y).toBeCloseTo(-10, 5);

    const dueEast = bearingToDelta({ ns: 'N', deg: 90, min: 0, sec: 0, ew: 'E', distance: 15 });
    expect(dueEast.x).toBeCloseTo(15, 5);
    expect(dueEast.y).toBeCloseTo(0, 5);

    const southWest45 = bearingToDelta({
      ns: 'S',
      deg: 45,
      min: 0,
      sec: 0,
      ew: 'W',
      distance: 10,
    });
    expect(southWest45.x).toBeCloseTo(-Math.SQRT1_2 * 10, 4);
    expect(southWest45.y).toBeCloseTo(Math.SQRT1_2 * 10, 4);
  });

  it('parses the full Minalabac Philippine TCT description and skips BLLM tie-line & Area footer', () => {
    const fullTct = `
      Beginning at a point marked "1" on the plan being S., 65 deg. 48' E.,
      6000.14 m from BLLM No. 1, Cad-524-D, Municipality of Minalabac, Camarines Sur, thence;

      ${SAMPLE_PH_TCT_TEXT}

      Area: EIGHT THOUSAND EIGHT HUNDRED (8,800) SQUARE METERS
    `;

    const courses = parsePhilippineTechnicalDescription(fullTct);
    expect(courses).toHaveLength(8);
    expect(courses[0]).toMatchObject({ ns: 'S', deg: 89, min: 54, sec: 0, ew: 'W', distance: 49.48 });
    expect(courses[2]).toMatchObject({ ns: 'N', deg: 29, min: 6, sec: 0, ew: 'W', distance: 51.12 });
    expect(courses[3]).toMatchObject({ ns: 'N', deg: 60, min: 54, sec: 0, ew: 'E', distance: 38.46 });
    expect(courses[7]).toMatchObject({ ns: 'S', deg: 16, min: 18, sec: 0, ew: 'E', distance: 89.27 });
  });

  it('computes ~8,800 m² area and tight closure for the Minalabac 8-line TCT parcel', () => {
    const courses = parsePhilippineTechnicalDescription(SAMPLE_PH_TCT_TEXT);
    const traverse = computeTraverse(courses, { applyBowditch: true });

    expect(traverse.points).toHaveLength(8);
    // The TCT lists 8,800 square meters; computed traverse should match within ~5 m²
    expect(traverse.areaSqM).toBeGreaterThan(8790);
    expect(traverse.areaSqM).toBeLessThan(8810);
    // Closure error on real TCT surveys is tiny (sub-meter)
    expect(traverse.closureErrorMeters).toBeLessThan(0.2);
    expect(traverse.perimeterMeters).toBeCloseTo(422.89, 0);
  });

  it('parses prose TCT sentences with semicolons, degree symbols, seconds, and DUE directions', () => {
    const text = `
      thence DUE EAST, 20.00 m. to point 2;
      thence S 0° 00' 00" E, 15.00 m. to point 3;
      thence DUE WEST, 20.00 m. to point 4;
      thence DUE NORTH, 15.00 m. to point of beginning.
    `;
    const courses = parsePhilippineTechnicalDescription(text);
    expect(courses).toHaveLength(4);

    const traverse = computeTraverse(courses, { applyBowditch: true });
    expect(traverse.areaSqM).toBeCloseTo(300, 1);
    expect(traverse.closureErrorMeters).toBeCloseTo(0, 3);
  });

  it('formats quadrant bearings and round-trips polygons cleanly back to bearing courses', () => {
    expect(formatQuadrantBearing({ x: 0, y: 10 }, { x: 0, y: 0 })).toBe('DUE NORTH');
    expect(formatQuadrantBearing({ x: 0, y: 0 }, { x: 10, y: 0 })).toBe('DUE EAST');
    expect(formatQuadrantBearing({ x: 0, y: 0 }, { x: 10, y: 10 })).toBe("S 45° 00' E");

    const parsed = parsePhilippineTechnicalDescription(SAMPLE_PH_TCT_TEXT);
    const traverse = computeTraverse(parsed, { applyBowditch: true });
    const roundTripped = polygonToBearingCourses(traverse.points);
    expect(roundTripped).toHaveLength(8);
    expect(roundTripped[0].ns).toBe('S');
    expect(roundTripped[0].ew).toBe('W');
    expect(roundTripped[0].distance).toBeCloseTo(49.48, 0);
  });
});
