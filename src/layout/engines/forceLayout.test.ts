import { describe, expect, it } from 'vitest';
import type {Layout } from '../../contracts/Layout'
import type { Pattern } from '../../model';
import { addEdge } from '../../model/pattern';
import { buildPattern, layoutOf, must } from '../../utils/test-utils';
import { ForceLayoutEngine } from '../engines/forceLayout';
import { computeBounds } from '../layoutUtils';
import { emptyLayout } from '../layoutUtils';
import { forceLayout } from '../engines/forceLayout';
import { layoutFromPositions } from '../layoutUtils';
import { withPlacement } from '../layoutUtils';

const dist = (l: Layout, a: string, b: string) => {
  const p = l.placements[a];
  const q = l.placements[b];
  if (!p || !q) throw new Error('brak pozycji');
  return Math.hypot(p.x - q.x, p.y - q.y);
};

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

describe('forceLayout', () => {
  it('dla pustego wzoru zwraca pusty układ', () => {
    expect(forceLayout(buildPattern()).placements).toEqual({});
  });

  it('dwa połączone wierzchołki lądują w odległości docelowej (50)', () => {
    expect(dist(forceLayout(buildPattern('ch', 'ch')), 's0', 's1')).toBeCloseTo(50, 0);
  });

  it('łańcuch: sąsiedzi są w pobliżu odległości docelowej, wynik skończony', () => {
    const l = forceLayout(buildPattern('ch', 'ch', 'ch', 'ch', 'ch', 'ch'));
    expect(allFinite(l)).toBe(true);
    for (let i = 0; i < 5; i++) {
      const d = dist(l, `s${i}`, `s${i + 1}`);
      expect(d).toBeGreaterThan(40);
      expect(d).toBeLessThan(60);
    }
  });

  it('jest deterministyczny', () => {
    const p = buildPattern('ch', 'ch', 'ch', 'sc');
    expect(forceLayout(p)).toEqual(forceLayout(p));
  });

  it('bez poprzedniego układu centruje graf w (0, 0)', () => {
    const l = forceLayout(buildPattern('ch', 'ch', 'ch', 'ch'));
    const ps = Object.values(l.placements);
    expect(ps.reduce((s, q) => s + q.x, 0) / ps.length).toBeCloseTo(0, 5);
    expect(ps.reduce((s, q) => s + q.y, 0) / ps.length).toBeCloseTo(0, 5);
  });

  it('z poprzednim układem nie centruje (widok się nie przesuwa)', () => {
    const prev = layoutOf({ s0: [1000, 1000], s1: [1010, 1000] });
    const l = forceLayout(buildPattern('ch', 'ch'), prev);
    expect(l.placements['s1']?.x).toBeGreaterThan(900);
  });

  it('ponowne rozmieszczenie gotowego układu prawie go nie zmienia', () => {
    let p: Pattern = buildPattern('ch', 'ch', 'ch', 'ch', 'sc');
    p = must(addEdge(p, 'insertion', 's4', 's1'));
    const first = forceLayout(p);
    const second = forceLayout(p, first);
    for (const id of Object.keys(p.stitches)) {
      const a = first.placements[id];
      const b = second.placements[id];
      expect(Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0))).toBeLessThan(2);
    }
  });

  it('radzi sobie z otworem i krawędziami surrounding', () => {
    let p = buildPattern('ch', 'ch', 'ch', 'hole');
    for (const to of ['s0', 's1', 's2']) p = must(addEdge(p, 'surrounding', 's3', to));
    const l = forceLayout(p);
    expect(Object.keys(l.placements)).toHaveLength(4);
    expect(allFinite(l)).toBe(true);
  });

  it('radzi sobie z grafem niespójnym', () => {
    const p: Pattern = {
      stitches: {
        a: { id: 'a', type: 'ch', layer: 1, order: 0 },
        b: { id: 'b', type: 'ch', layer: 1, order: 1 },
      },
      edges: [],
      cursor: 'b',
      currentLayer: 1,
      nextOrder: 2,
    };
    const l = forceLayout(p);
    expect(allFinite(l)).toBe(true);
    expect(dist(l, 'a', 'b')).toBeGreaterThan(1);
  });
});

describe('ForceLayoutEngine', () => {
  it('zwraca układ z pozycjami wszystkich wierzchołków', async () => {
    const res = await new ForceLayoutEngine().computeLayout(buildPattern('ch', 'ch', 'sc'));
    expect(res.ok).toBe(true);
    if (res.ok) expect(Object.keys(res.layout.placements)).toHaveLength(3);
  });
});
