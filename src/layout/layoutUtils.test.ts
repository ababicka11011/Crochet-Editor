import { describe, expect, it } from 'vitest';
import type { Layout } from '../contracts/Layout';
import { buildPattern, layoutOf } from '../utils/test-utils';
import { computeBounds, emptyLayout, layoutFromPositions, withPlacement } from './layoutUtils';

const allFinite = (l: Layout) =>
  Object.values(l.placements).every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));

describe('computeBounds', () => {
  it('dla pustego układu zwraca domyślny prostokąt', () => {
    expect(computeBounds({})).toEqual({ minX: -50, minY: -50, maxX: 50, maxY: 50 });
  });

  it('obejmuje wszystkie punkty z marginesem 30', () => {
    const b = computeBounds({
      a: { x: 10, y: 20, rotation: 0, sw: 1, sh: 1 },
      b: { x: -5, y: 40, rotation: 0, sw: 1, sh: 1 },
    });
    expect(b).toEqual({ minX: -35, minY: -10, maxX: 40, maxY: 70 });
  });
});

describe('withPlacement', () => {
  it('dla nowego id ustawia pozycję i wartości domyślne', () => {
    const l = withPlacement(emptyLayout(), 's0', { x: 3, y: 4 });
    expect(l.placements['s0']).toEqual({ x: 3, y: 4, rotation: 0, sw: 1, sh: 1 });
  });

  it('zachowuje rotację i skalę istniejącego wpisu', () => {
    const base: Layout = {
      placements: { s0: { x: 0, y: 0, rotation: 0.5, sw: 2, sh: 3 } },
      bounds: computeBounds({}),
    };
    const l = withPlacement(base, 's0', { x: 9, y: 9 });
    expect(l.placements['s0']).toEqual({ x: 9, y: 9, rotation: 0.5, sw: 2, sh: 3 });
  });

  it('nie mutuje oryginału i aktualizuje granice', () => {
    const base = layoutOf({ s0: [0, 0] });
    const l = withPlacement(base, 's1', { x: 100, y: 0 });
    expect(Object.keys(base.placements)).toEqual(['s0']);
    expect(l.bounds.maxX).toBe(130);
  });
});

describe('layoutFromPositions', () => {
  it('używa podanych pozycji, gdy są kompletne', () => {
    const p = buildPattern('ch', 'ch');
    const l = layoutFromPositions(p, { s0: { x: 1, y: 2 }, s1: { x: 3, y: 4 } });
    expect(l.placements['s0']).toMatchObject({ x: 1, y: 2 });
    expect(l.placements['s1']).toMatchObject({ x: 3, y: 4 });
  });

  it('uzupełnia brakujące pozycje układem automatycznym', () => {
    const p = buildPattern('ch', 'ch', 'ch');
    for (const positions of [null, { s0: { x: 1, y: 2 } }]) {
      const l = layoutFromPositions(p, positions);
      expect(Object.keys(l.placements).sort()).toEqual(['s0', 's1', 's2']);
      expect(allFinite(l)).toBe(true);
    }
  });
});
