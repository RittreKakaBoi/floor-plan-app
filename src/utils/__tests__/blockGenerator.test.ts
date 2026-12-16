import { describe, expect, it } from 'vitest';
import type { FurnitureItem } from '../../types/floorplan';
import { generateBlockFromPrompt } from '../blockGenerator';
import { parseAndValidateFloorPlan, serializeFloorPlan } from '../serialization';

describe('prompt-to-CAD block generator', () => {
  it('generates L-shaped kitchen counters with explicit metric dimensions', () => {
    const spec = generateBlockFromPrompt('L-shaped kitchen counter 2.5x2.0m');
    expect(spec.kind).toBe('custom');
    expect(spec.width).toBe(2.5);
    expect(spec.height).toBe(2.0);
    expect(spec.customShapes?.length).toBeGreaterThan(6);
  });

  it('generates kitchen island with requested stool count and parses cm/ft units', () => {
    const island = generateBlockFromPrompt('Kitchen island with 4 stools 240cm x 95cm');
    expect(island.kind).toBe('custom');
    expect(island.width).toBe(2.4);
    expect(island.height).toBe(0.95);
    // 4 stools => 8 circle shapes (outer + inner per stool)
    const circles = island.customShapes?.filter((s) => s.kind === 'circle') ?? [];
    expect(circles).toHaveLength(8);

    const ftBlock = generateBlockFromPrompt('6ft x 3ft dining table');
    expect(ftBlock.width).toBeCloseTo(1.83, 2);
    expect(ftBlock.height).toBeCloseTo(0.91, 2);
  });

  it('routes built-in kitchen appliances (sink, stove, fridge) to native CAD kinds', () => {
    expect(generateBlockFromPrompt('double sink').kind).toBe('sink');
    expect(generateBlockFromPrompt('6 burner gas stove').kind).toBe('stove');
    expect(generateBlockFromPrompt('6 burner gas stove').width).toBe(0.95);
    expect(generateBlockFromPrompt('double door ref').kind).toBe('fridge');
    expect(generateBlockFromPrompt('double door ref').width).toBe(0.95);
  });

  it('generates bathroom, living, site, and arbitrary fallback custom blocks', () => {
    expect(generateBlockFromPrompt('toilet').customShapes?.length).toBeGreaterThan(2);
    expect(generateBlockFromPrompt('shower 1.2m').width).toBe(1.2);
    expect(generateBlockFromPrompt('round dining table 1.4m').height).toBe(1.4);
    expect(generateBlockFromPrompt('carport SUV').width).toBe(4.5);

    const custom = generateBlockFromPrompt('Grand Piano 1.6x2.0m');
    expect(custom.kind).toBe('custom');
    expect(custom.label).toBe('Grand Piano');
    expect(custom.width).toBe(1.6);
    expect(custom.height).toBe(2.0);
  });

  it('serializes and re-validates kitchen & generated custom blocks cleanly in JSON', () => {
    const islandSpec = generateBlockFromPrompt('Kitchen island with 3 stools 2.1x1.0m');
    const items: FurnitureItem[] = [
      {
        id: 'furn_stove',
        type: 'furniture',
        kind: 'stove',
        x: 2,
        y: 1,
        width: 0.75,
        height: 0.65,
        rotation: 0,
        label: '4-Burner Range',
      },
      {
        id: 'furn_island',
        type: 'furniture',
        kind: islandSpec.kind,
        x: 4,
        y: 2.5,
        width: islandSpec.width,
        height: islandSpec.height,
        rotation: 0,
        label: islandSpec.label,
        customShapes: islandSpec.customShapes,
        generatedPrompt: islandSpec.prompt,
      },
    ];

    const json = serializeFloorPlan('Kitchen Layout', items);
    const parsed = parseAndValidateFloorPlan(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.doc.items).toHaveLength(2);
      const loadedIsland = parsed.doc.items[1] as FurnitureItem;
      expect(loadedIsland.customShapes?.length).toBe(islandSpec.customShapes?.length);
    }
  });
});
