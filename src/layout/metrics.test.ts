import { describe, expect, it } from 'vitest';
import type { Layout, StitchPlacement } from '../contracts/Layout';
import type { Edge, Pattern, Stitch, StitchType } from '../model';
import { STITCH_GEOMETRY } from '../model/stitchCatalog';
import { buildPattern, layoutOf, must } from '../utils/test-utils';
import { overlapMetrics, aspectViolations, edgeLengthError, orientationError, layerRegularity } from './metrics';
import { addEdge } from '../model/pattern';
import type { Vec } from './geometry/vec';

const DEG = Math.PI / 180;

/** Obraca i przesuwa cały układ razem z obrotami symboli. */
function transformed(l: Layout, angle: number, dx: number, dy: number): Layout {
  const c = Math.cos(angle), s = Math.sin(angle);
  const placements = Object.fromEntries(Object.entries(l.placements).map(([id, p]) => [
    id, { ...p, x: c * p.x - s * p.y + dx, y: s * p.x + c * p.y + dy, rotation: p.rotation + angle },
  ]));
  return { ...l, placements };
}

describe('overlapMetrics', () => {
  // Funkcje pomocnicze do tworzenia wzorów i układów do testów kolizji.
  const place = (x: number, y: number, rotation = 0): StitchPlacement => ({ x, y, rotation, sw: 1, sh: 1 });

  function make(
    items: { id: string; type: StitchType; pl: StitchPlacement }[],
    edges: Edge[] = [],
  ): { pattern: Pattern; layout: Layout } {
    const stitches: Record<string, Stitch> = {};
    const placements: Record<string, StitchPlacement> = {};
    items.forEach((it, order) => {
      stitches[it.id] = { id: it.id, type: it.type, layer: 1, order };
      placements[it.id] = it.pl;
    });
    return {
      pattern: { stitches, edges, cursor: null, currentLayer: 1, nextOrder: items.length },
      layout: { placements, bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 } },
    };
  }

  it('sąsiednie oczka w odstępie jednej szerokości nie kolidują', () => {
    const { pattern, layout } = make([
      { id: 'a', type: 'dc', pl: place(0, 0) },
      { id: 'b', type: 'dc', pl: place(1, 0) },
    ]);
    expect(overlapMetrics(pattern, layout).collisionCount).toBe(0);
  });

  it('niewielki obrót sąsiada nie powoduje kolizji', () => {
    const { pattern, layout } = make([
      { id: 'a', type: 'dc', pl: place(0, 0) },
      { id: 'b', type: 'dc', pl: place(1, 0, (10 * Math.PI) / 180) },
    ]);
    expect(overlapMetrics(pattern, layout).collisionCount).toBe(0);
  });

  it('symbole w tym samym miejscu kolidują', () => {
    const { pattern, layout } = make([
      { id: 'a', type: 'sc', pl: place(0, 0) },
      { id: 'b', type: 'sc', pl: place(0.1, 0) },
    ]);
    const m = overlapMetrics(pattern, layout);
    expect(m.collisionCount).toBe(1);
    expect(m.overlapRatio).toBe(1);
    expect(m.collidingIds.sort()).toEqual(['a', 'b']);
  });

  it('nachodzenie poniżej tolerancji nie jest kolizją', () => {
    // obrys sc ma szerokość 0.6; odstęp 0.59 daje nachodzenie ok. 1.7% szerokości
    const { pattern, layout } = make([
      { id: 'a', type: 'sc', pl: place(0, 0) },
      { id: 'b', type: 'sc', pl: place(0.59, 0) },
    ]);
    expect(overlapMetrics(pattern, layout).collisionCount).toBe(0);
  });

  it('uwzględnia parę oczko - punkt wbicia', () => {
    const { pattern, layout } = make(
      [
        { id: 'a', type: 'dc', pl: place(0, 0) },
        { id: 'b', type: 'dc', pl: place(0, -0.5) },
      ],
      [{ kind: 'insertion', from: 'b', to: 'a', insertion: 'both-loops' }],
    );
    expect(overlapMetrics(pattern, layout).collisionCount).toBe(1);
  });

  it('pomija oczka bez geometrii (magiczne kółko)', () => {
    const { pattern, layout } = make([
      { id: 'm', type: 'mr', pl: place(0, 0) },
      { id: 'a', type: 'sc', pl: place(0, 0) },
    ]);
    expect(overlapMetrics(pattern, layout).collisionCount).toBe(0);
  });

  it('pusty wzór daje zera', () => {
    const { pattern, layout } = make([]);
    expect(overlapMetrics(pattern, layout)).toEqual({
      overlapRatio: 0, collisionCount: 0, meanOverlapDepth: 0, collidingIds: [],
    });
  });
});

describe('aspectViolations', () => {
// s0 = ch, s1 = sc, s2 = hdc, s3 = dc, s4 = tr
const pattern = buildPattern('ch', 'sc', 'hdc', 'dc', 'tr');
const ID: Partial<Record<StitchType, string>> = { ch: 's0', sc: 's1', hdc: 's2', dc: 's3', tr: 's4' };

/** Wszystkie oczka w proporcjach bazowych (sw = sh = 1); pozycje bez znaczenia dla tej metryki. */
const baseLayout = (): Layout =>
  layoutOf({ s0: [0, 0], s1: [50, 0], s2: [100, 0], s3: [150, 0], s4: [200, 0] });

  /** Ustawia skale jednego oczka (zwraca nowy układ). */
  function scaled(l: Layout, id: string, sw: number, sh: number): Layout {
    const p = l.placements[id]!;
    return { ...l, placements: { ...l.placements, [id]: { ...p, sw, sh } } };
  }

  const geom = (t: StitchType) => STITCH_GEOMETRY[t]!;
  const ratio = (t: StitchType, sw: number, sh: number) =>
    (geom(t).baseHeight * sh) / (geom(t).baseWidth * sw);
  const preferred = (t: StitchType) => geom(t).baseHeight / geom(t).baseWidth;

  it('proporcje bazowe: brak naruszeń, koszt 0', () => {
    const m = aspectViolations(pattern, baseLayout());
    expect(m.violatingStitches).toEqual([]);
    expect(m.meanShapeCost).toBe(0);
  });

  it('ocenia tylko oczka z obiema wymiarami (bez łańcuszka)', () => {
    const m = aspectViolations(pattern, baseLayout());
    expect(m.stitchesWithGeometryCount).toBe(4);   // sc, hdc, dc, tr
  });

  it('pusty wzór: zera', () => {
    expect(aspectViolations(buildPattern(), layoutOf({}))).toEqual({
      violatingStitches: [], meanShapeCost: 0, stitchesWithGeometryCount: 0,
    });
  });

  describe('naruszenia zakresu [minRatio, maxRatio]', () => {
    it('rozciągnięty słupek (H/W powyżej maxRatio)', () => {
      const sh = 1.5;
      expect(ratio('dc', 1, sh)).toBeGreaterThan(geom('dc').maxRatio!);   // założenie testu
      const m = aspectViolations(pattern, scaled(baseLayout(), ID.dc!, 1, sh));
      expect(m.violatingStitches).toEqual([ID.dc]);
    });

    it('ściśnięty słupek (H/W poniżej minRatio)', () => {
      const sh = 0.7;
      expect(ratio('dc', 1, sh)).toBeLessThan(geom('dc').minRatio!);
      const m = aspectViolations(pattern, scaled(baseLayout(), ID.dc!, 1, sh));
      expect(m.violatingStitches).toEqual([ID.dc]);
    });

    it('zwężenie (mniejsze sw) też zwiększa H/W', () => {
      const sw = 0.5;
      expect(ratio('dc', sw, 1)).toBeGreaterThan(geom('dc').maxRatio!);
      const m = aspectViolations(pattern, scaled(baseLayout(), ID.dc!, sw, 1));
      expect(m.violatingStitches).toEqual([ID.dc]);
    });

    it('jednakowe skalowanie w obu osiach nie zmienia proporcji', () => {
      const m = aspectViolations(pattern, scaled(baseLayout(), ID.tr!, 1.4, 1.4));
      expect(m.violatingStitches).toEqual([]);
      expect(m.meanShapeCost).toBeCloseTo(0, 12);
    });

    it('odchylenie w zakresie nie jest naruszeniem', () => {
      const sh = 1.1;
      const r = ratio('dc', 1, sh);
      expect(r).toBeGreaterThan(preferred('dc'));
      expect(r).toBeLessThan(geom('dc').maxRatio!);
      expect(aspectViolations(pattern, scaled(baseLayout(), ID.dc!, 1, sh)).violatingStitches).toEqual([]);
    });

    it('wartość dokładnie na granicy nie jest naruszeniem', () => {
      // sh dobrane tak, żeby H/W = maxRatio
      const sh = geom('sc').maxRatio! * geom('sc').baseWidth / geom('sc').baseHeight;
      const m = aspectViolations(pattern, scaled(baseLayout(), ID.sc!, 1, sh));
      expect(m.violatingStitches).toEqual([]);
    });

    it('kilka naruszeń: wszystkie oczka na liście', () => {
      let l = scaled(baseLayout(), ID.sc!, 1, 2);
      l = scaled(l, ID.tr!, 1, 0.5);
      expect(aspectViolations(pattern, l).violatingStitches.sort()).toEqual([ID.sc, ID.tr].sort());
    });
  });

  describe('koszt kształtu', () => {
    it('kwadrat odchylenia od proporcji bazowych, uśredniony po ocenionych oczkach', () => {
      const sh = 1.1;   // w zakresie - koszt liczony także bez naruszenia
      const cost = (ratio('dc', 1, sh) - preferred('dc')) ** 2;
      const m = aspectViolations(pattern, scaled(baseLayout(), ID.dc!, 1, sh));
      expect(m.meanShapeCost).toBeCloseTo(cost / 4, 12);
    });

    it('jest symetryczny: rozciągnięcie i ściśnięcie o tyle samo H/W dają ten sam koszt', () => {
      const d = 0.3;
      const up = 1 + d / preferred('hdc');
      const down = 1 - d / preferred('hdc');
      const a = aspectViolations(pattern, scaled(baseLayout(), ID.hdc!, 1, up)).meanShapeCost;
      const b = aspectViolations(pattern, scaled(baseLayout(), ID.hdc!, 1, down)).meanShapeCost;
      expect(a).toBeCloseTo(b, 12);
    });
  });

  describe('pomijane oczka', () => {
    it('łańcuszek z dowolnymi skalami nie jest oceniany', () => {
      const m = aspectViolations(pattern, scaled(baseLayout(), ID.ch!, 0.1, 10));
      expect(m.violatingStitches).toEqual([]);
      expect(m.stitchesWithGeometryCount).toBe(4);
    });

    it('magiczne kółko i otwór nie są oceniane', () => {
      const p = buildPattern('mr', 'sc', 'hole');
      const l = layoutOf({ s0: [0, 0], s1: [50, 0], s2: [100, 0] });
      expect(aspectViolations(p, l).stitchesWithGeometryCount).toBe(1);
    });

    it('oczko bez pozycji jest pomijane', () => {
      const l = baseLayout();
      const rest = Object.fromEntries(Object.entries(l.placements).filter(([id]) => id !== ID.dc));const m = aspectViolations(pattern, { ...l, placements: rest });
      expect(m.stitchesWithGeometryCount).toBe(3);
    });
  });

  it('nie modyfikuje danych wejściowych', () => {
    const l = scaled(baseLayout(), ID.dc!, 1, 1.5);
    const before = structuredClone(l);
    aspectViolations(pattern, l);
    expect(l).toEqual(before);
  });
});

describe('edgeLengthError', () => {
  const h = (t: 'sc' | 'hdc' | 'dc' | 'tr') => STITCH_GEOMETRY[t]!.baseHeight;

  const withInsertion = (p: Pattern, from: string, to: string) =>
    must(addEdge(p, 'insertion', from, to));


  it('pusty wzór: zera', () => {
    expect(edgeLengthError(buildPattern(), layoutOf({}))).toEqual({
      meanPreviousEdgeLengthError: 0, previousEdgeCount: 0,
      meanInsertionEdgeLengthError: 0, insertionEdgeCount: 0,
    });
  });

  describe('previous: odległość = połowa sumy szerokości', () => {
    it('łańcuszki w odstępie 1: błąd 0', () => {
      const p = buildPattern('ch', 'ch', 'ch');
      const m = edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [1, 0], s2: [2, 0] }));
      expect(m.meanPreviousEdgeLengthError).toBeCloseTo(0, 12);
      expect(m.previousEdgeCount).toBe(2);
    });

    it('błąd względny |d - d*| / d*', () => {
      const p = buildPattern('ch', 'ch');
      expect(edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [1.5, 0] })).meanPreviousEdgeLengthError)
        .toBeCloseTo(0.5, 12);
    });

    it('za krótka i za długa krawędź o tyle samo dają ten sam błąd', () => {
      const p = buildPattern('ch', 'ch');
      const short = edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [0.7, 0] }));
      const long = edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [1.3, 0] }));
      expect(short.meanPreviousEdgeLengthError).toBeCloseTo(long.meanPreviousEdgeLengthError, 12);
    });

    it('wynik to średnia po krawędziach', () => {
      const p = buildPattern('ch', 'ch', 'ch');
      // błędy 0 i 0.5 -> średnia 0.25
      const m = edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [1, 0], s2: [2.5, 0] }));
      expect(m.meanPreviousEdgeLengthError).toBeCloseTo(0.25, 12);
    });

    it('krawędź do magicznego kółka (brak geometrii) nie jest oceniana', () => {
      const p = buildPattern('mr', 'ch');
      expect(edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [5, 0] })).previousEdgeCount).toBe(0);
    });
  });

  describe('insertion: odległość między górami = wysokość oczka wbijanego', () => {
    it.each(['sc', 'hdc', 'dc', 'tr'] as const)('%s wbity w łańcuszek dokładnie nad nim: błąd 0', (t) => {
      const p = withInsertion(buildPattern('ch', t), 's1', 's0');
      const m = edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [0, -h(t)] }));
      expect(m.insertionEdgeCount).toBe(1);
      expect(m.meanInsertionEdgeLengthError).toBeCloseTo(0, 12);
    });

    it('wysokość rodzica nie wpływa na odległość docelową', () => {
      // dc wbity w dc: góry oddalone o wysokość dc, nie o średnią wysokości
      const p = withInsertion(buildPattern('ch', 'dc', 'dc'), 's2', 's1');
      const m = edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [1, 0], s2: [1, -h('dc')] }));
      expect(m.meanInsertionEdgeLengthError).toBeCloseTo(0, 12);
    });

    it('niższe oczko na wyższym: odległość = wysokość niższego', () => {
      const p = withInsertion(buildPattern('ch', 'tr', 'sc'), 's2', 's1');
      const m = edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [1, 0], s2: [1, -h('sc')] }));
      expect(m.meanInsertionEdgeLengthError).toBeCloseTo(0, 12);
    });

    it('wbicie w magiczne kółko: odległość = wysokość oczka', () => {
      const p = withInsertion(buildPattern('mr', 'sc'), 's1', 's0');
      const m = edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [0, -h('sc')] }));
      expect(m.insertionEdgeCount).toBe(1);
      expect(m.meanInsertionEdgeLengthError).toBeCloseTo(0, 12);
    });

    it('rozciągnięte wbicie: błąd względny', () => {
      const p = withInsertion(buildPattern('ch', 'dc'), 's1', 's0');
      const m = edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [0, -1.5 * h('dc')] }));
      expect(m.meanInsertionEdgeLengthError).toBeCloseTo(0.5, 12);
    });

    it('kierunek krawędzi nie ma znaczenia - liczy się odległość', () => {
      const p = withInsertion(buildPattern('ch', 'dc'), 's1', 's0');
      const m = edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [h('dc'), 0] }));
      expect(m.meanInsertionEdgeLengthError).toBeCloseTo(0, 12);
    });
  });

  describe('rozdzielenie i pomijanie krawędzi', () => {
    it('previous i insertion liczone osobno', () => {
      const p = withInsertion(buildPattern('ch', 'sc'), 's1', 's0');
      // previous s1->s0 i insertion s1->s0 mają tę samą długość, ale inne wartości docelowe
      const m = edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [0, -2] }));
      expect(m.previousEdgeCount).toBe(1);
      expect(m.insertionEdgeCount).toBe(1);
      expect(m.meanPreviousEdgeLengthError).toBeCloseTo(1, 12);   // d* = 1 (szerokości), d = 2
      expect(m.meanInsertionEdgeLengthError).toBeCloseTo(1, 12);  // d* = 1 (wysokość sc), d = 2
    });

    it('krawędzie slip-stitch i surrounding nie są oceniane', () => {
      let p = buildPattern('ch', 'ch', 'ch');
      p = must(addEdge(p, 'slip-stitch', 's2', 's0'));
      const m = edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [1, 0], s2: [2, 0] }));
      expect(m.previousEdgeCount).toBe(2);
      expect(m.insertionEdgeCount).toBe(0);
    });

    it('krawędź bez pozycji jednego końca jest pomijana', () => {
      const p = buildPattern('ch', 'ch', 'ch');
      const m = edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [1, 0] }));
      expect(m.previousEdgeCount).toBe(1);
    });

    it('oczko bez wysokości jako dziecko (d* = 0) jest pomijane', () => {
      // łańcuszka nie można wbić przez model - krawędź dodana ręcznie
      const p0 = buildPattern('ch', 'ch');
      const p: Pattern = { ...p0, edges: [...p0.edges, { kind: 'insertion', from: 's1', to: 's0' }] };
      expect(edgeLengthError(p, layoutOf({ s0: [0, 0], s1: [1, 0] })).insertionEdgeCount).toBe(0);
    });
  });

  it('nie zależy od przesunięcia i obrotu całego układu', () => {
    const p = withInsertion(buildPattern('ch', 'ch', 'dc'), 's2', 's1');
    const l = layoutOf({ s0: [0, 0], s1: [1.2, 0], s2: [1.1, -2.3] });
    const a = edgeLengthError(p, l);
    const b = edgeLengthError(p, transformed(l, 0.7, 40, -15));
    expect(b.meanPreviousEdgeLengthError).toBeCloseTo(a.meanPreviousEdgeLengthError, 9);
    expect(b.meanInsertionEdgeLengthError).toBeCloseTo(a.meanInsertionEdgeLengthError, 9);
  });
});

describe('orientationError', () => {
  /** Ustawia obrót jednego oczka (zwraca nowy układ). */
  function rotated(l: Layout, id: string, rotation: number): Layout {
    const p = l.placements[id]!;
    return { ...l, placements: { ...l.placements, [id]: { ...p, rotation } } };
  }

  function withInsertions(p: Pattern, ...pairs: [string, string][]): Pattern {
    return pairs.reduce((acc, [from, to]) => must(addEdge(acc, 'insertion', from, to)), p);
  }

  // półsłupek (s1) wbity w łańcuszek (s0)
  const single = withInsertions(buildPattern('ch', 'sc'), ['s1', 's0']);

  it('pusty wzór: zera', () => {
    expect(orientationError(buildPattern(), layoutOf({}))).toEqual({
      medianDegree: 0, maxDegree: 0, measuredStitches: 0, skippedStitches: 0,
    });
  });

  it('wzór bez wbić (same łańcuszki) nie jest oceniany', () => {
    const m = orientationError(buildPattern('ch', 'ch', 'ch'),
      layoutOf({ s0: [0, 0], s1: [1, 0], s2: [2, 0] }));
    expect(m.measuredStitches).toBe(0);
    expect(m.skippedStitches).toBe(0);
  });

  describe('błąd pojedynczego oczka', () => {
    const above = layoutOf({ s0: [0, 0], s1: [0, -1] });   // oczko dokładnie nad rodzicem

    it('symbol pionowo nad rodzicem: 0°', () => {
      const m = orientationError(single, above);
      expect(m.measuredStitches).toBe(1);
      expect(m.medianDegree).toBeCloseTo(0, 9);
      expect(m.maxDegree).toBeCloseTo(0, 9);
    });

    it.each([10, 45, 90])('symbol odchylony o %i°', (deg) => {
      const m = orientationError(single, rotated(above, 's1', deg * DEG));
      expect(m.maxDegree).toBeCloseTo(deg, 9);
    });

    it('odchylenie w drugą stronę daje ten sam błąd', () => {
      const m = orientationError(single, rotated(above, 's1', -30 * DEG));
      expect(m.maxDegree).toBeCloseTo(30, 9);
    });

    it('symbol odwrócony do góry nogami: 180°', () => {
      const m = orientationError(single, rotated(above, 's1', Math.PI));
      expect(m.maxDegree).toBeCloseTo(180, 9);
    });

    it('oczko na prawo od rodzica, symbol obrócony o 90°: 0°', () => {
      const l = rotated(layoutOf({ s0: [0, 0], s1: [1, 0] }), 's1', Math.PI / 2);
      expect(orientationError(single, l).maxDegree).toBeCloseTo(0, 9);
    });

    it('liczy się kierunek, nie odległość od rodzica', () => {
      const near = orientationError(single, rotated(layoutOf({ s0: [0, 0], s1: [0, -0.5] }), 's1', 20 * DEG));
      const far = orientationError(single, rotated(layoutOf({ s0: [0, 0], s1: [0, -5] }), 's1', 20 * DEG));
      expect(near.maxDegree).toBeCloseTo(far.maxDegree, 9);
    });
  });

  describe('kilku rodziców i wspólny rodzic', () => {
    it('ujęcie: kierunek liczony od średniej pozycji rodziców', () => {
      const p = withInsertions(buildPattern('ch', 'ch', 'sc'), ['s2', 's0'], ['s2', 's1']);
      // rodzice po bokach, oczko nad środkiem między nimi
      const m = orientationError(p, layoutOf({ s0: [-1, 0], s1: [1, 0], s2: [0, -1] }));
      expect(m.measuredStitches).toBe(1);
      expect(m.maxDegree).toBeCloseTo(0, 9);
    });

    it('wachlarz z jednego rodzica (dodanie) nie jest błędem, gdy symbole wskazują od rodzica', () => {
      const p = withInsertions(buildPattern('ch', 'sc', 'sc'), ['s1', 's0'], ['s2', 's0']);
      let l = layoutOf({ s0: [0, 0], s1: [-Math.SQRT1_2, -Math.SQRT1_2], s2: [Math.SQRT1_2, -Math.SQRT1_2] });
      l = rotated(l, 's1', -45 * DEG);
      l = rotated(l, 's2', 45 * DEG);
      const m = orientationError(p, l);
      expect(m.measuredStitches).toBe(2);
      expect(m.maxDegree).toBeCloseTo(0, 5);
    });

    it('wbicie w magiczne kółko jest oceniane jak każde inne', () => {
      const p = withInsertions(buildPattern('mr', 'sc'), ['s1', 's0']);
      expect(orientationError(p, layoutOf({ s0: [0, 0], s1: [0, -1] })).measuredStitches).toBe(1);
    });
  });

  describe('mediana i maksimum', () => {
    // trzy półsłupki, każdy nad własnym łańcuszkiem
    const three = withInsertions(
      buildPattern('ch', 'ch', 'ch', 'sc', 'sc', 'sc'),
      ['s3', 's0'], ['s4', 's1'], ['s5', 's2'],
    );
    const base = layoutOf({ s0: [0, 0], s1: [3, 0], s2: [6, 0], s3: [0, -1], s4: [3, -1], s5: [6, -1] });

    it('nieparzysta liczba: mediana to wartość środkowa, maksimum to największa', () => {
      let l = rotated(base, 's4', 10 * DEG);
      l = rotated(l, 's5', 90 * DEG);
      const m = orientationError(three, l);
      expect(m.measuredStitches).toBe(3);
      expect(m.medianDegree).toBeCloseTo(10, 9);
      expect(m.maxDegree).toBeCloseTo(90, 9);
    });

    it('mediana jest odporna na pojedyncze odstające oczko', () => {
      const m = orientationError(three, rotated(base, 's5', 170 * DEG));
      expect(m.medianDegree).toBeCloseTo(0, 9);
      expect(m.maxDegree).toBeCloseTo(170, 9);
    });

    it('parzysta liczba: mediana to średnia dwóch środkowych', () => {
      const two = withInsertions(buildPattern('ch', 'ch', 'sc', 'sc'), ['s2', 's0'], ['s3', 's1']);
      let l = layoutOf({ s0: [0, 0], s1: [3, 0], s2: [0, -1], s3: [3, -1] });
      l = rotated(l, 's2', 20 * DEG);
      l = rotated(l, 's3', 40 * DEG);
      expect(orientationError(two, l).medianDegree).toBeCloseTo(30, 9);
    });
  });

  describe('pomijane oczka', () => {
    it('oczko zbyt blisko rodzica (kierunek przypadkowy)', () => {
      const m = orientationError(single, layoutOf({ s0: [0, 0], s1: [0, -0.05] }));
      expect(m.measuredStitches).toBe(0);
      expect(m.skippedStitches).toBe(1);
    });

    it('oczko bez pozycji', () => {
      const m = orientationError(single, layoutOf({ s0: [0, 0] }));
      expect(m.skippedStitches).toBe(1);
    });

    it('żaden rodzic nie ma pozycji', () => {
      const m = orientationError(single, layoutOf({ s1: [0, -1] }));
      expect(m.skippedStitches).toBe(1);
    });

    it('część rodziców bez pozycji: liczy od pozostałych', () => {
      const p = withInsertions(buildPattern('ch', 'ch', 'sc'), ['s2', 's0'], ['s2', 's1']);
      const m = orientationError(p, layoutOf({ s0: [5, 0], s2: [5, -1] }));
      expect(m.measuredStitches).toBe(1);
      expect(m.maxDegree).toBeCloseTo(0, 9);
    });

    it('oczka bez rodzica nie są liczone jako pominięte', () => {
      const m = orientationError(single, layoutOf({ s0: [0, 0], s1: [0, -1] }));
      expect(m.measuredStitches + m.skippedStitches).toBe(1);   // tylko s1, łańcuszek s0 nie
    });
  });

  it('nie zależy od przesunięcia i obrotu całego układu', () => {
    let l = layoutOf({ s0: [0, 0], s1: [0.3, -1] });
    l = rotated(l, 's1', 25 * DEG);
    const a = orientationError(single, l);
    const b = orientationError(single, transformed(l, 1.1, 30, -7));
    expect(b.maxDegree).toBeCloseTo(a.maxDegree, 9);
  });

  it('nie modyfikuje danych wejściowych', () => {
    const l = rotated(layoutOf({ s0: [0, 0], s1: [0, -1] }), 's1', 0.4);
    const before = structuredClone(l);
    orientationError(single, l);
    expect(l).toEqual(before);
  });
});

describe('layerRegularity', () => {
  /** Wzór z oczek podanych typów; layers[i] to warstwa oczka s{i}. */
  function patternWithLayers(types: StitchType[], layers: number[]): Pattern {
    const p = buildPattern(...types);
    const stitches = Object.fromEntries(Object.values(p.stitches).map((s) => [
      s.id, { ...s, layer: layers[s.order] ?? s.layer },
    ]));
    return { ...p, stitches };
  }

  /** Układ z listy punktów: punkt i -> oczko s{i}. */
  const layoutFrom = (points: Vec[]): Layout =>
    layoutOf(Object.fromEntries(points.map((p, i) => [`s${i}`, [p.x, p.y]])));

  /** n punktów równomiernie na okręgu. */
  const circle = (n: number, r: number, c: Vec = { x: 0, y: 0 }, phase = 0): Vec[] =>
    Array.from({ length: n }, (_, k) => {
      const a = phase + (2 * Math.PI * k) / n;
      return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
    });

  /** Punkty na okręgu pod podanymi kątami (w stopniach) i promieniami. */
  const polar = (degs: number[], radii: number[], c: Vec = { x: 0, y: 0 }): Vec[] =>
    degs.map((d, i) => ({ x: c.x + radii[i]! * Math.cos(d * DEG), y: c.y + radii[i]! * Math.sin(d * DEG) }));

  const scaleAll = (pts: Vec[], k: number) => pts.map((p) => ({ x: p.x * k, y: p.y * k }));

  /** Współczynnik zmienności (populacyjny) - do wyliczania oczekiwanych wartości. */
  const cv = (xs: number[]) => {
    const m = xs.reduce((s, x) => s + x, 0) / xs.length;
    return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length) / m;
  };

  // magiczne kółko + 6 półsłupków w warstwie 1
  const MR6_TYPES: StitchType[] = ['mr', 'sc', 'sc', 'sc', 'sc', 'sc', 'sc'];
  const MR6_LAYERS = [0, 1, 1, 1, 1, 1, 1];
  const mr6 = patternWithLayers(MR6_TYPES, MR6_LAYERS);

  it('pusty wzór: zera i podany rodzaj warstw', () => {
    expect(layerRegularity(buildPattern(), layoutOf({}), 'round')).toEqual({
      kind: 'round', shapeDeviation: 0, spacingCV: 0, measuredLayers: 0, skippedLayers: 0,
    });
    expect(layerRegularity(buildPattern(), layoutOf({}), 'row').kind).toBe('row');
  });

  describe('okrążenia', () => {
    it('równy okrąg wokół magicznego kółka: 0 i 0', () => {
      const m = layerRegularity(mr6, layoutFrom([{ x: 0, y: 0 }, ...circle(6, 1)]), 'round');
      expect(m.measuredLayers).toBe(1);
      expect(m.shapeDeviation).toBeCloseTo(0, 9);
      expect(m.spacingCV).toBeCloseTo(0, 9);
    });

    it('magiczne kółko nie jest liczone jako punkt warstwy', () => {
      // mr w warstwie 1 razem z oczkami - nadal idealny okrąg
      const p = patternWithLayers(MR6_TYPES, [1, 1, 1, 1, 1, 1, 1]);
      const m = layerRegularity(p, layoutFrom([{ x: 0, y: 0 }, ...circle(6, 1)]), 'round');
      expect(m.shapeDeviation).toBeCloseTo(0, 9);
    });

    it('dwa równe okrążenia: 0 i 0, dwie ocenione warstwy', () => {
      const types: StitchType[] = ['mr', ...Array<StitchType>(18).fill('sc')];
      const layers = [0, ...Array(6).fill(1), ...Array(12).fill(2)];
      const pts = [{ x: 0, y: 0 }, ...circle(6, 1), ...circle(12, 2, undefined, 0.1)];
      const m = layerRegularity(patternWithLayers(types, layers), layoutFrom(pts), 'round');
      expect(m.measuredLayers).toBe(2);
      expect(m.shapeDeviation).toBeCloseTo(0, 9);
      expect(m.spacingCV).toBeCloseTo(0, 9);
    });

    it('nierówne promienie: CV promieni', () => {
      const radii = [1, 2, 1, 2, 1, 2];
      const pts = polar([0, 60, 120, 180, 240, 300], radii);
      const m = layerRegularity(mr6, layoutFrom([{ x: 0, y: 0 }, ...pts]), 'round');
      expect(m.shapeDeviation).toBeCloseTo(cv(radii), 9);   // 1/3
      expect(m.spacingCV).toBeCloseTo(0, 9);
    });

    it('nierówne odstępy kątowe: CV odstępów (z domknięciem okręgu)', () => {
      const degs = [0, 10, 120, 180, 240, 300];
      const gaps = [10, 110, 60, 60, 60, 60];               // ostatni: 360 - 300
      const pts = polar(degs, Array(6).fill(1));
      const m = layerRegularity(mr6, layoutFrom([{ x: 0, y: 0 }, ...pts]), 'round');
      expect(m.shapeDeviation).toBeCloseTo(0, 9);
      expect(m.spacingCV).toBeCloseTo(cv(gaps), 9);
    });

    it('środek z magicznego kółka, nie ze środka ciężkości oczek', () => {
      // okrąg wokół (0,0), ale mr przesunięte - promienie liczone od mr są nierówne
      const pts = circle(6, 1);
      const centered = layerRegularity(mr6, layoutFrom([{ x: 0, y: 0 }, ...pts]), 'round');
      const shifted = layerRegularity(mr6, layoutFrom([{ x: 0.5, y: 0 }, ...pts]), 'round');
      expect(centered.shapeDeviation).toBeCloseTo(0, 9);
      expect(shifted.shapeDeviation).toBeGreaterThan(0.1);
    });

    it('bez magicznego kółka: środek pierwszej warstwy', () => {
      const p = patternWithLayers(Array<StitchType>(6).fill('ch'), Array(6).fill(1));
      const m = layerRegularity(p, layoutFrom(circle(6, 1, { x: 7, y: -3 })), 'round');
      expect(m.measuredLayers).toBe(1);
      expect(m.shapeDeviation).toBeCloseTo(0, 9);
    });

    it('wynik to średnia po warstwach', () => {
      const types: StitchType[] = ['mr', ...Array<StitchType>(12).fill('sc')];
      const layers = [0, ...Array(6).fill(1), ...Array(6).fill(2)];
      const radii2 = [2, 4, 2, 4, 2, 4];
      const pts = [{ x: 0, y: 0 }, ...circle(6, 1), ...polar([0, 60, 120, 180, 240, 300], radii2)];
      const m = layerRegularity(patternWithLayers(types, layers), layoutFrom(pts), 'round');
      expect(m.shapeDeviation).toBeCloseTo((0 + cv(radii2)) / 2, 9);
    });

    it('nie zależy od skali ani przesunięcia (CV jest bezwymiarowe)', () => {
      const pts = [{ x: 0, y: 0 }, ...polar([0, 50, 120, 180, 250, 300], [1, 1.2, 1, 0.9, 1, 1.1])];
      const a = layerRegularity(mr6, layoutFrom(pts), 'round');
      const moved = scaleAll(pts, 50).map((p) => ({ x: p.x + 300, y: p.y - 80 }));
      const b = layerRegularity(mr6, layoutFrom(moved), 'round');
      expect(b.shapeDeviation).toBeCloseTo(a.shapeDeviation, 9);
      expect(b.spacingCV).toBeCloseTo(a.spacingCV, 9);
    });
  });

  describe('rzędy', () => {
    const row5 = patternWithLayers(Array<StitchType>(5).fill('ch'), Array(5).fill(1));
    const line = (dir: Vec, gaps: number[] = [1, 1, 1, 1]) => {
      const pts: Vec[] = [{ x: 0, y: 0 }];
      for (const g of gaps) {
        const last = pts.at(-1)!;
        pts.push({ x: last.x + dir.x * g, y: last.y + dir.y * g });
      }
      return pts;
    };

    it.each([
      ['poziomy', { x: 1, y: 0 }],
      ['pionowy', { x: 0, y: 1 }],
      ['ukośny', { x: Math.SQRT1_2, y: Math.SQRT1_2 }],
    ])('prosty, równo rozstawiony rząd (%s): 0 i 0', (_name, dir) => {
      const m = layerRegularity(row5, layoutFrom(line(dir)), 'row');
      expect(m.measuredLayers).toBe(1);
      expect(m.shapeDeviation).toBeCloseTo(0, 9);
      expect(m.spacingCV).toBeCloseTo(0, 9);
    });

    it('nierówne odstępy: CV odstępów', () => {
      const gaps = [1, 2, 1, 2];
      const m = layerRegularity(row5, layoutFrom(line({ x: 1, y: 0 }, gaps)), 'row');
      expect(m.shapeDeviation).toBeCloseTo(0, 9);
      expect(m.spacingCV).toBeCloseTo(cv(gaps), 9);
    });

    it('zygzak: odchylenie standardowe od prostej', () => {
      // symetryczny zygzak - dopasowana prosta to oś x, odchylenia ±0.5
      const p = patternWithLayers(Array<StitchType>(4).fill('ch'), Array(4).fill(1));
      const pts = [{ x: -1.5, y: 0.5 }, { x: -0.5, y: -0.5 }, { x: 0.5, y: -0.5 }, { x: 1.5, y: 0.5 }];
      expect(layerRegularity(p, layoutFrom(pts), 'row').shapeDeviation).toBeCloseTo(0.5, 9);
    });

    it('odchylenie od prostej jest w jednostkach modelu (rośnie ze skalą układu)', () => {
      const p = patternWithLayers(Array<StitchType>(4).fill('ch'), Array(4).fill(1));
      const pts = [{ x: -1.5, y: 0.5 }, { x: -0.5, y: -0.5 }, { x: 0.5, y: -0.5 }, { x: 1.5, y: 0.5 }];
      const m = layerRegularity(p, layoutFrom(scaleAll(pts, 50)), 'row');
      expect(m.shapeDeviation).toBeCloseTo(25, 9);   // dlatego computeMetrics przelicza układ przez toModel
    });
  });

  describe('pomijanie warstw i oczek', () => {
    it('warstwa z mniej niż 3 oczkami jest pomijana', () => {
      const types: StitchType[] = ['ch', 'ch', 'sc', 'sc', 'sc'];
      const p = patternWithLayers(types, [1, 1, 2, 2, 2]);
      const pts = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -1 }, { x: 1, y: -1 }, { x: 2, y: -1 }];
      const m = layerRegularity(p, layoutFrom(pts), 'row');
      expect(m.measuredLayers).toBe(1);
      expect(m.skippedLayers).toBe(1);
    });

    it('otwory nie są liczone jako punkty warstwy', () => {
      // 3 łańcuszki w linii + otwór daleko od niej: bez otworu rząd jest prosty
      const p = patternWithLayers(['ch', 'ch', 'ch', 'hole'], [1, 1, 1, 1]);
      const pts = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 5 }];
      expect(layerRegularity(p, layoutFrom(pts), 'row').shapeDeviation).toBeCloseTo(0, 9);
    });

    it('oczka bez pozycji są pomijane', () => {
      const p = patternWithLayers(Array<StitchType>(4).fill('ch'), Array(4).fill(1));
      const l = layoutOf({ s0: [0, 0], s1: [1, 0], s2: [2, 0] });   // s3 bez pozycji
      const m = layerRegularity(p, l, 'row');
      expect(m.measuredLayers).toBe(1);
      expect(m.shapeDeviation).toBeCloseTo(0, 9);
    });

    it('kolejność warstw wg numeru, nie wg kolejności oczek we wzorze', () => {
      // warstwa 2 (równa) zdefiniowana wcześniej niż warstwa 1 (nierówna) - środek z warstwy 1
      const types: StitchType[] = Array<StitchType>(12).fill('ch');
      const layers = [...Array(6).fill(2), ...Array(6).fill(1)];
      const pts = [...circle(6, 2), ...circle(6, 1)];
      const m = layerRegularity(patternWithLayers(types, layers), layoutFrom(pts), 'round');
      expect(m.measuredLayers).toBe(2);
      expect(m.shapeDeviation).toBeCloseTo(0, 9);
    });
  });

  it('nie modyfikuje danych wejściowych', () => {
    const l = layoutFrom([{ x: 0, y: 0 }, ...circle(6, 1)]);
    const before = structuredClone(l);
    layerRegularity(mr6, l, 'round');
    expect(l).toEqual(before);
  });
});