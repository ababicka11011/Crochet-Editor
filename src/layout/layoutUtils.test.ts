import { describe, expect, it } from 'vitest';
import { buildPattern, layoutOf } from '../utils/test-utils';
import { placeNewStitches, pruneLayout } from './layoutUtils';

describe('placeNewStitches', () => {
  it('otwór ląduje w środku ciężkości wszystkich łańcuszków łuku (np. pierścienia)', () => {
    const base = buildPattern('ch', 'ch', 'ch', 'ch');
    const layout = layoutOf({ s0: [0, 0], s1: [100, 0], s2: [100, 100], s3: [0, 100] });
    const withHole = {
      ...base,
      stitches: {
        ...base.stitches,
        s4: { id: 's4', type: 'hole' as const, layer: 1, order: 4, surroundingNodes: ['s0', 's1', 's2', 's3'] },
      },
      nextOrder: 5,
    };
    const res = placeNewStitches(withHole, layout, ['s4']);
    expect(res.ok && res.layout.placements['s4']).toMatchObject({ x: 50, y: 50 });
  });

    it('nie mutuje przekazanego układu (zwykłe oczko)', () => {
    const p = buildPattern('ch', 'ch');
    const layout = layoutOf({ s0: [0, 0] });
    const res = placeNewStitches(p, layout, ['s1']);
    expect(res.ok).toBe(true);
    expect(layout.placements['s1']).toBeUndefined();
    expect(Object.keys(layout.placements)).toEqual(['s0']);
  });

  it('nie mutuje przekazanego układu (otwór)', () => {
    const base = buildPattern('ch', 'ch', 'ch');
    const layout = layoutOf({ s0: [0, 0], s1: [100, 0], s2: [200, 0] });
    const withHole = {
      ...base,
      stitches: {
        ...base.stitches,
        s3: { id: 's3', type: 'hole' as const, layer: 1, order: 3, surroundingNodes: ['s0', 's1', 's2'] },
      },
      nextOrder: 4,
    };
    const res = placeNewStitches(withHole, layout, ['s3']);
    expect(res.ok).toBe(true);
    expect(res.ok && res.layout.placements['s3']).toBeDefined();
    expect(layout.placements['s3']).toBeUndefined();
    expect(Object.keys(layout.placements)).toEqual(['s0', 's1', 's2']);
  });

  it('zwraca nowy obiekt placements, a nie ten sam', () => {
    const p = buildPattern('ch', 'ch');
    const layout = layoutOf({ s0: [0, 0] });
    const res = placeNewStitches(p, layout, ['s1']);
    expect(res.ok && res.layout.placements).not.toBe(layout.placements);
  });
});

describe('pruneLayout', () => {
  it('usuwa pozycje oczek, których nie ma we wzorze, bez mutowania wejścia', () => {
    const p = buildPattern('ch');
    const layout = layoutOf({ s0: [0, 0], s1: [50, 0] });
    const res = pruneLayout(p, layout);
    expect(res.ok && Object.keys(res.layout.placements)).toEqual(['s0']);
    expect(Object.keys(layout.placements)).toEqual(['s0', 's1']);
  });
});