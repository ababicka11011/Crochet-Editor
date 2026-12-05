import { describe, expect, it } from 'vitest';
import type { Layout, LayoutEngine } from '../contracts/Layout';
import type { Pattern } from '../model';
import { addEdge } from '../model/pattern';
import { buildPattern, layoutOf, must } from '../utils/test-utils';
import { ForceLayoutEngine, forceLayout } from './engines/forceLayout';
import { D3LayoutEngine } from './engines/d3Layout';
import { ColaLayoutEngine } from './engines/colaLayout';
import { emptyLayout, placeNewStitches } from './layoutUtils';
import { EDGE_LEN } from './geometry/edgeGeometry';

interface EngineCase {
  name: string;
  engine: LayoutEngine;
  /** dopuszczalne odchylenie od długości docelowej (px) */
  edgeTol: number;
  /** dopuszczalne przesunięcie przy ponownym rozmieszczeniu gotowego układu (px) */
  stableTol: number;
}

const cases: EngineCase[] = [
  { name: 'SMACOF', engine: new ForceLayoutEngine(), edgeTol: 10, stableTol: 2 },
  { name: 'd3-force', engine: new D3LayoutEngine(), edgeTol: 15, stableTol: 15 },
  { name: 'WebCoLa', engine: new ColaLayoutEngine(), edgeTol: 10, stableTol: 5 },
];

/** Uruchamia silnik i rozpakowuje wynik - błąd silnika przerywa test z czytelnym komunikatem. */
async function run(engine: LayoutEngine, p: Pattern, previous?: Layout): Promise<Layout> {
  const res = await engine.computeLayout(p, previous ? { previous } : undefined);
  if (!res.ok) throw new Error(`${engine.id}: ${res.error}`);
  return res.layout;
}

const dist = (l: Layout, a: string, b: string) => {
  const p = l.placements[a];
  const q = l.placements[b];
  if (!p || !q) throw new Error('brak pozycji');
  return Math.hypot(p.x - q.x, p.y - q.y);
};

const allFinite = (l: Layout) =>
  Object.values(l.placements).every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));

describe.each(cases)('$name - kontrakt silnika', ({ engine, edgeTol, stableTol }) => {
  it('dla pustego wzoru zwraca pusty układ', async () => {
    expect((await run(engine, buildPattern())).placements).toEqual({});
  });

  it('zwraca pozycje wszystkich wierzchołków', async () => {
    const l = await run(engine, buildPattern('ch', 'ch', 'sc'));
    expect(Object.keys(l.placements)).toHaveLength(3);
    expect(allFinite(l)).toBe(true);
  });

  it('dwa połączone wierzchołki lądują w odległości docelowej (50)', async () => {
    const d = dist(await run(engine, buildPattern('ch', 'ch')), 's0', 's1');
    expect(Math.abs(d - 50)).toBeLessThan(edgeTol);
  });

  it('łańcuch: sąsiedzi w pobliżu odległości docelowej', async () => {
    const l = await run(engine, buildPattern('ch', 'ch', 'ch', 'ch', 'ch', 'ch'));
    expect(allFinite(l)).toBe(true);
    for (let i = 0; i < 5; i++) {
      expect(Math.abs(dist(l, `s${i}`, `s${i + 1}`) - 50)).toBeLessThan(edgeTol);
    }
  });

  it('jest deterministyczny', async () => {
    const p = buildPattern('ch', 'ch', 'ch', 'sc');
    expect(await run(engine, p)).toEqual(await run(engine, p));
  });

  it('z poprzednim układem nie przesuwa widoku', async () => {
    const prev = layoutOf({ s0: [1000, 1000], s1: [1010, 1000] });
    const l = await run(engine, buildPattern('ch', 'ch'), prev);
    expect(l.placements['s1']?.x).toBeGreaterThan(900);
  });

  it('ponowne rozmieszczenie gotowego układu prawie go nie zmienia', async () => {
    let p: Pattern = buildPattern('ch', 'ch', 'ch', 'ch', 'sc');
    p = must(addEdge(p, 'insertion', 's4', 's1'));
    const first = await run(engine, p);
    const second = await run(engine, p, first);
    for (const id of Object.keys(p.stitches)) {
      const a = first.placements[id]!;
      const b = second.placements[id]!;
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(stableTol);
    }
  });

  it('radzi sobie z otworem i krawędziami surrounding', async () => {
    let p = buildPattern('ch', 'ch', 'ch', 'hole');
    for (const to of ['s0', 's1', 's2']) p = must(addEdge(p, 'surrounding', 's3', to));
    const l = await run(engine, p);
    expect(Object.keys(l.placements)).toHaveLength(4);
    expect(allFinite(l)).toBe(true);
  });

  it('radzi sobie z grafem niespójnym', async () => {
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
    const l = await run(engine, p);
    expect(allFinite(l)).toBe(true);
    expect(dist(l, 'a', 'b')).toBeGreaterThan(1);
  });

  it('oczko bez krawędzi wbicia (w trakcie edycji) nie przerywa obliczeń', async () => {
    const l = await run(engine, buildPattern('ch', 'ch', 'dc'));
    expect(Object.keys(l.placements)).toHaveLength(3);
    expect(allFinite(l)).toBe(true);
  });

  it('rozmieszcza cały łańcuch naraz: każde oczko obok poprzedniego, bez nakładania', () => {
    const p = buildPattern('ch', 'ch', 'ch', 'ch');
    const res = placeNewStitches(p, emptyLayout(), ['s0', 's1', 's2', 's3']);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const pts = ['s0', 's1', 's2', 's3'].map((id) => res.layout.placements[id]!);
    for (let i = 1; i < pts.length; i++) {
      expect(Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y)).toBeCloseTo(EDGE_LEN, 5);
    }
  });
});

describe('forceLayout (SMACOF) - zachowanie specyficzne', () => {
  it('bez poprzedniego układu centruje graf w (0, 0)', () => {
    const l = forceLayout(buildPattern('ch', 'ch', 'ch', 'ch'));
    const ps = Object.values(l.placements);
    expect(ps.reduce((s, q) => s + q.x, 0) / ps.length).toBeCloseTo(0, 5);
    expect(ps.reduce((s, q) => s + q.y, 0) / ps.length).toBeCloseTo(0, 5);
  });
});