import { describe, expect, it } from 'vitest';
import type { Layout } from '../contracts/Layout';
import { buildPattern, layoutOf, must } from '../utils/test-utils';
import { computeBounds, emptyLayout, finalizeLayout, layoutFromPositions, placeNewStitches, withPlacement, pruneLayout } from './layoutUtils';
import { EDGE_LEN } from './geometry/edgeGeometry';
import { STITCH_GEOMETRY } from '../model/stitchCatalog';
import type { Pattern } from '../model';
import { addEdge } from '../model/pattern';

const L = EDGE_LEN;
const h = (t: 'sc' | 'hdc' | 'dc' | 'tr') => STITCH_GEOMETRY[t]!.baseHeight * L;

function withInsertions(p: Pattern, ...pairs: [string, string][]): Pattern {
  return pairs.reduce((acc, [from, to]) => must(addEdge(acc, 'insertion', from, to)), p);
}

/** Zmienia wybrane pola pozycji jednego oczka (zwraca nowy układ). */
function patched(l: Layout, id: string, fields: Partial<Layout['placements'][string]>): Layout {
  return { ...l, placements: { ...l.placements, [id]: { ...l.placements[id]!, ...fields } } };
}

/** Rozpakowuje wynik placeNewStitches. */
function placed(p: Pattern, l: Layout, ids: string[]): Layout {
  const res = placeNewStitches(p, l, ids);
  if (!res.ok) throw new Error(res.error);
  return res.layout;
}

const at = (l: Layout, id: string) => {
  const q = l.placements[id];
  if (!q) throw new Error(`brak pozycji ${id}`);
  return q;
};

const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

const allFinite = (l: Layout) =>
  Object.values(l.placements).every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));

describe('pruneLayout', () => {
  it('usuwa pozycje oczek, których nie ma we wzorze, bez mutowania wejścia', () => {
    const p = buildPattern('ch');
    const layout = layoutOf({ s0: [0, 0], s1: [50, 0] });
    const res = pruneLayout(p, layout);
    expect(res.ok && Object.keys(res.layout.placements)).toEqual(['s0']);
    expect(Object.keys(layout.placements)).toEqual(['s0', 's1']);
  });
});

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

describe('placeNewStitches', () => {
  describe('łańcuszki', () => {
    it('kolejny łańcuszek stoi o szerokość oczka obok poprzedniego', () => {
      const p = buildPattern('ch', 'ch');
      close(at(placed(p, layoutOf({ s0: [0, 0] }), ['s1']), 's1'), { x: L, y: 0 });
    });

    it('kontynuuje kierunek dwóch poprzednich oczek', () => {
      const p = buildPattern('ch', 'ch', 'ch');
      const l = placed(p, layoutOf({ s0: [0, 0], s1: [0, L] }), ['s2']);   // łańcuch idzie w dół
      close(at(l, 's2'), { x: 0, y: 2 * L });
    });

    it('cały łańcuch naraz: każde oczko obok poprzedniego, bez nakładania', () => {
      const p = buildPattern('ch', 'ch', 'ch', 'ch');
      const l = placed(p, layoutOf({}), ['s0', 's1', 's2', 's3']);
      for (let i = 1; i < 4; i++) {
        const a = at(l, `s${i - 1}`), b = at(l, `s${i}`);
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(L, 6);
      }
    });

    it('łańcuszek bez poprzednika nie ląduje na istniejących oczkach', () => {
      const p: Pattern = {
        ...buildPattern('ch'),
        stitches: {
          ...buildPattern('ch').stitches,
          x: { id: 'x', type: 'ch', layer: 0, order: 9 },
        },
      };
      const l = placed(p, layoutOf({ s0: [0, 0] }), ['x']);
      expect(Math.hypot(at(l, 'x').x, at(l, 'x').y)).toBeGreaterThan(L / 2);
    });
  });

  describe('oczka wbite', () => {
    it.each(['sc', 'dc'] as const)('%s stoi nad rodzicem w odległości swojej wysokości', (t) => {
      const p = withInsertions(buildPattern('ch', t), ['s1', 's0']);
      close(at(placed(p, layoutOf({ s0: [0, 0] }), ['s1']), 's1'), { x: 0, y: -h(t) });
    });

    it('kierunek wynika z obrotu rodzica (rodzic obrócony o 90°)', () => {
      const p = withInsertions(buildPattern('ch', 'sc'), ['s1', 's0']);
      const l = patched(layoutOf({ s0: [0, 0] }), 's0', { rotation: Math.PI / 2 });
      close(at(placed(p, l, ['s1']), 's1'), { x: h('sc'), y: 0 });
    });

    it('ujęcie: od średniej pozycji rodziców', () => {
      const p = withInsertions(buildPattern('ch', 'ch', 'sc'), ['s2', 's0'], ['s2', 's1']);
      const l = placed(p, layoutOf({ s0: [0, 0], s1: [L, 0] }), ['s2']);
      close(at(l, 's2'), { x: L / 2, y: -h('sc') });
    });

    it('drugie oczko w tym samym rodzicu nie nakłada się na pierwsze', () => {
      const p = withInsertions(buildPattern('ch', 'sc', 'sc'), ['s1', 's0'], ['s2', 's0']);
      const l = placed(p, layoutOf({ s0: [0, 0], s1: [0, -h('sc')] }), ['s2']);
      expect(Math.abs(at(l, 's2').x - at(l, 's1').x)).toBeGreaterThan(0);
    });

    it('oczko bez krawędzi wbicia: wynik z opisem błędu', () => {
      const p = buildPattern('ch', 'sc');
      expect(placeNewStitches(p, layoutOf({ s0: [0, 0] }), ['s1']).ok).toBe(false);
    });
  });

  describe('ogólne', () => {
    it('pusta lista nowych oczek: układ bez zmian', () => {
      const l = layoutOf({ s0: [3, 4] });
      expect(placed(buildPattern('ch'), l, []).placements).toEqual(l.placements);
    });

    it('nie przesuwa oczek, które już mają pozycję', () => {
      const p = buildPattern('ch', 'ch', 'ch');
      const l = placed(p, layoutOf({ s0: [0, 0], s1: [7, 3] }), ['s2']);
      close(at(l, 's0'), { x: 0, y: 0 });
      close(at(l, 's1'), { x: 7, y: 3 });
    });

    it('nie modyfikuje układu wejściowego', () => {
      const p = buildPattern('ch', 'ch');
      const l = layoutOf({ s0: [0, 0] });
      const before = structuredClone(l);
      placeNewStitches(p, l, ['s1']);
      expect(l).toEqual(before);
    });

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
});

describe('finalizeLayout', () => {
  const single = (t: 'sc' | 'dc') => withInsertions(buildPattern('ch', t), ['s1', 's0']);

  describe('obrót', () => {
    it('oczko pionowo nad rodzicem: obrót 0', () => {
      const f = finalizeLayout(single('sc'), layoutOf({ s0: [0, 0], s1: [0, -h('sc')] }));
      expect(at(f, 's1').rotation).toBeCloseTo(0, 9);
    });

    it('oczko przesunięte w prawo o 45°: obrót π/4', () => {
      const d = h('sc') / Math.SQRT2;
      const f = finalizeLayout(single('sc'), layoutOf({ s0: [0, 0], s1: [d, -d] }));
      expect(at(f, 's1').rotation).toBeCloseTo(Math.PI / 4, 9);
    });

    it('ujęcie: obrót od średniej pozycji rodziców', () => {
      const p = withInsertions(buildPattern('ch', 'ch', 'sc'), ['s2', 's0'], ['s2', 's1']);
      const f = finalizeLayout(p, layoutOf({ s0: [-L, 0], s1: [L, 0], s2: [0, -h('sc')] }));
      expect(at(f, 's2').rotation).toBeCloseTo(0, 9);
    });

    it('magiczne kółko i otwór: obrót 0', () => {
      const p = buildPattern('mr', 'sc', 'hole');
      const l = patched(patched(layoutOf({ s0: [0, 0], s1: [L, 0], s2: [2 * L, 0] }), 's0', { rotation: 1 }), 's2', { rotation: 2 });
      const f = finalizeLayout(p, l);
      expect(at(f, 's0').rotation).toBe(0);
      expect(at(f, 's2').rotation).toBe(0);
    });

    it('łańcuszek: wzdłuż łańcucha, „góra” w stronę oczek w niego wbitych (nad)', () => {
      const p = withInsertions(buildPattern('ch', 'ch', 'ch', 'sc'), ['s3', 's1']);
      const f = finalizeLayout(p, layoutOf({ s0: [0, 0], s1: [L, 0], s2: [2 * L, 0], s3: [L, -h('sc')] }));
      expect(at(f, 's1').rotation).toBeCloseTo(0, 9);
    });

    it('łańcuszek z oczkami wbitymi od dołu jest obrócony o π', () => {
      const p = withInsertions(buildPattern('ch', 'ch', 'ch', 'sc'), ['s3', 's1']);
      const f = finalizeLayout(p, layoutOf({ s0: [0, 0], s1: [L, 0], s2: [2 * L, 0], s3: [L, h('sc')] }));
      expect(Math.cos(at(f, 's1').rotation)).toBeCloseTo(-1, 9);
    });

    it('łańcuszek bez dzieci przejmuje zwrot poprzedniego łańcuszka', () => {
      // s0-s1-s2-s3 łańcuszki, s4 (sc) wbity w s1 od dołu
      const p = withInsertions(buildPattern('ch', 'ch', 'ch', 'ch', 'sc'), ['s4', 's1']);
      const f = finalizeLayout(p, layoutOf({
        s0: [0, 0], s1: [L, 0], s2: [2 * L, 0], s3: [3 * L, 0], s4: [L, h('sc')],
      }));
      expect(Math.cos(at(f, 's1').rotation)).toBeCloseTo(-1, 9);   // dzieci od dołu
      expect(Math.cos(at(f, 's2').rotation)).toBeCloseTo(-1, 9);   // brak dzieci - jak s1
    });

    it('ostatni łańcuszek przed innym oczkiem leży w linii łańcucha', () => {
      const p = withInsertions(buildPattern('ch', 'ch', 'ch', 'sc'), ['s3', 's1']);
      const f = finalizeLayout(p, layoutOf({ s0: [0, 0], s1: [L, 0], s2: [2 * L, 0], s3: [L, -h('sc')] }));
      expect(Math.abs(Math.sin(at(f, 's2').rotation))).toBeCloseTo(0, 9);   // poziomo, nie przekrzywiony
    });
  });

  describe('skale', () => {
    it('oczko w odległości swojej wysokości od rodzica: sh = 1', () => {
      const f = finalizeLayout(single('dc'), layoutOf({ s0: [0, 0], s1: [0, -h('dc')] }));
      expect(at(f, 's1').sh).toBeCloseTo(1, 9);
    });

    it('oczko dwa razy dalej: sh = 2', () => {
      const f = finalizeLayout(single('dc'), layoutOf({ s0: [0, 0], s1: [0, -2 * h('dc')] }));
      expect(at(f, 's1').sh).toBeCloseTo(2, 9);
    });

    it('szerokość z odstępu do sąsiadów w warstwie', () => {
      const p = buildPattern('ch', 'ch', 'ch');
      const f = finalizeLayout(p, layoutOf({ s0: [0, 0], s1: [1.5 * L, 0], s2: [3 * L, 0] }));
      expect(at(f, 's1').sw).toBeCloseTo(1.5, 9);
    });

    it('sąsiad z innej warstwy nie wpływa na szerokość', () => {
      const p0 = buildPattern('ch', 'ch', 'ch');
      const s2 = p0.stitches.s2!;
      const p: Pattern = { ...p0, stitches: { ...p0.stitches, s2: { ...s2, layer: s2.layer + 1 } } };
      const f = finalizeLayout(p, layoutOf({ s0: [0, 0], s1: [1.5 * L, 0], s2: [1.5 * L + 10, 0] }));
      expect(at(f, 's1').sw).toBeCloseTo(1.5, 9);
    });

    it('oczko bez rodzica i bez sąsiadów: skale 1', () => {
      const f = finalizeLayout(buildPattern('ch'), layoutOf({ s0: [0, 0] }));
      expect(at(f, 's0')).toMatchObject({ sw: 1, sh: 1 });
    });
  });

  describe('ogólne', () => {
    it('nie zmienia pozycji ani granic', () => {
      const l = layoutOf({ s0: [0, 0], s1: [3, -40] });
      const f = finalizeLayout(single('sc'), l);
      expect(at(f, 's1')).toMatchObject({ x: 3, y: -40 });
      expect(f.bounds).toEqual(l.bounds);
    });

    it('pomija oczka bez pozycji', () => {
      const f = finalizeLayout(single('sc'), layoutOf({ s0: [0, 0] }));
      expect(Object.keys(f.placements)).toEqual(['s0']);
    });

    it('nie modyfikuje układu wejściowego', () => {
      const l = layoutOf({ s0: [0, 0], s1: [10, -30] });
      const before = structuredClone(l);
      finalizeLayout(single('sc'), l);
      expect(l).toEqual(before);
    });

    it('jest idempotentny', () => {
      const p = withInsertions(buildPattern('ch', 'ch', 'ch', 'dc'), ['s3', 's1']);
      const once = finalizeLayout(p, layoutOf({ s0: [0, 0], s1: [L, 5], s2: [2 * L, 0], s3: [L + 20, -90] }));
      expect(finalizeLayout(p, once)).toEqual(once);
    });
  });
});
