import type { Stitch, StitchId, StitchType, Edge, Pattern } from '../model';
import type { Result } from '../contracts/Result.ts';
import { CATALOG } from './stitchCatalog.ts';
import { previousOf } from './patternQueries.ts';

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}
function err<T>(error: string): Result<T> {
  return { ok: false, error };
}

export function emptyPattern(): Pattern {
  return { stitches: {}, edges: [], cursor: null, currentLayer: 1, nextOrder: 0 };
}

/**
 * Dodaje wierzchołek wraz z krawędzią `previous` do bieżącego wierzchołka;
 * nowy wierzchołek staje się bieżącym.
 */
export function addVertex(p: Pattern, type: StitchType): Result<Pattern> {
  if (!p.cursor && type !== 'ch' && type !== 'mr') {
    return err('Wzór zaczyna się od łańcuszka (ch) lub magicznego kółka (mr).');
  }

  if (p.cursor && type === 'mr') {
    return err('Nie można dodać magicznego kółka (mr) w środku wzoru.');
  }

  const isHole = type === 'hole';
  const id = `s${p.nextOrder}`;
  const stitch: Stitch = { id, type, layer: p.currentLayer, order: p.nextOrder };
  const edges: Edge[] = [...p.edges];
  if (p.cursor && !isHole) edges.push({ kind: 'previous', from: id, to: p.cursor });
  return ok({
    ...p,
    stitches: { ...p.stitches, [id]: stitch },
    edges,
    cursor: isHole ? p.cursor : id, // otwór jest wirtualny - nić zostaje tam, gdzie była
    nextOrder: p.nextOrder + 1,
  });
}

/**
 * Dodaje krawędź insertion (nie zmienia bieżącego wierzchołka)
 * albo slip-stitch (bieżącym wierzchołkiem zostaje cel krawędzi).
 */
export function addEdge(
  p: Pattern,
  kind: 'insertion' | 'slip-stitch' | 'surrounding',
  from: StitchId,
  to: StitchId,
): Result<Pattern> {
  const a = p.stitches[from];
  const b = p.stitches[to];
  if (!a || !b) return err('Nie znaleziono wierzchołka.');
  if (from === to) return err('Krawędź musi łączyć dwa różne wierzchołki.');

  if (p.edges.some((e) => e.kind === kind && e.from === from && e.to === to && e.kind !== 'insertion')) {
    return err('Taka krawędź już istnieje.');
  }
  if (kind === 'surrounding') {
    if (a.type !== 'hole' || b.type === 'hole') {
      return err('Krawędź surrounding prowadzi od otworu (hole) do oczka na jego brzegu.');
    }
    if (b.order > a.order) {
      return err('Otwór dodaj po oczkach, które tworzą jego brzeg.');
    }
    return ok({ ...p, edges: [...p.edges, { kind, from, to }] });
  }
  if (kind === 'insertion') {
    if (!CATALOG[a.type].canInsert) {
      return err(`${CATALOG[a.type].label} nie jest wbijane w inne punkty.`);
    }
    if (b.order > a.order) {
      return err('Można wbić tylko w punkt utworzony wcześniej (wzór musi dać się wyszydełkować).');
    }
    // const prev = previousOf(p, from);
    // if (prev === to) {
    //   return err('Nie można wbić w poprzednie oczko.');
    // }
    return ok({ ...p, edges: [...p.edges, { kind, from, to, insertion: 'both-loops' }] });
  }
  if (b.type === 'hole') return err('Oczko ścisłe nie może prowadzić do otworu.');
  if (from !== p.cursor) {
    return err('Oczko ścisłe zaczyna się w bieżącym wierzchołku (zaznaczony pierścieniem).');
  }
  return ok({ ...p, edges: [...p.edges, { kind, from, to, layer: p.currentLayer }], cursor: to });
}

/** Usuwa najnowszy wierzchołek razem z jego krawędziami. */
export function removeLastStitch(p: Pattern): Result<Pattern> {
  const all = Object.values(p.stitches);
  const last = all.reduce<Stitch | null>((a, s) => (!a || s.order > a.order ? s : a), null);
  if (!last) return err('Wzór jest pusty.');
  const lastSlipStitchEdge = last.type === 'hole' ? undefined
    : p.edges.findLast((e) => e.kind === 'slip-stitch' && e.to === p.cursor);
  if (lastSlipStitchEdge) {
    // jeśli ostatnio dodana krawędź to oczko ścisłe, usuń odpowiadającą mu krawędź i cofnij kursor do miejsca, z którego wychodziła krawędź
    const newEdges = p.edges.filter(edge => edge !== lastSlipStitchEdge);
    const newPattern: Pattern = { ...p, edges: newEdges, cursor: lastSlipStitchEdge.from, currentLayer: p.currentLayer };
    return { ok: true, value: newPattern };
  }
  const prev = p.edges.find((e) => e.kind === 'previous' && e.from === last.id)?.to ?? null;
  const stitches = { ...p.stitches };
  delete stitches[last.id];
  const rest = Object.values(stitches);
  const newest = rest
    .filter((s) => s.type !== 'hole')
    .reduce<Stitch | null>((a, s) => (!a || s.order > a.order ? s : a), null);let cursor = p.cursor === last.id ? prev : p.cursor;
  if (cursor && !(cursor in stitches)) cursor = null;
  if (!cursor) cursor = newest?.id ?? null;
  return ok({
    ...p,
    stitches,
    edges: p.edges.filter((e) => e.from !== last.id && e.to !== last.id),
    cursor,
    currentLayer: rest.length === 0 ? 1 : p.currentLayer,
  });
}

/** Zmienia warstwę na kolejną */
export function startNewLayer(p: Pattern): Result<Pattern> {
  if (!p.cursor) return err('Najpierw dodaj wierzchołek.');
  const inLayer = Object.values(p.stitches).some((s) => s.layer === p.currentLayer);
  if (!inLayer) return err('Bieżąca warstwa jest pusta.');
  return ok({ ...p, currentLayer: p.currentLayer + 1 });
}

/** Tworzy węzeł odpowiadający otworowi pod łańcuszkiem */
export function createSpace(p: Pattern, surrounding: StitchId[]): Result<{ pattern: Pattern, id: StitchId }> {
  if (surrounding.length < 1) {
    return err('Potrzeba przynajmniej jednego otaczającego oczka');
  }

  // istnienie i typ - dla wszystkich, łącznie z pierwszym
  const stitches: Stitch[] = [];
  for (const id of surrounding) {
    const s = p.stitches[id];
    if (!s) return err(`Oczko ${id} nie istnieje.`);
    if (s.type !== 'ch') return err('Nie wszystkie otaczające oczka są oczkami łańcuszka.');
    stitches.push(s);
  }

  // kolejność wykonania niezależnie od kolejności zaznaczenia
  const ordered = stitches.sort((a, b) => a.order - b.order).map((s) => s.id);

  // każdy kolejny łańcuszek bezpośrednio po poprzednim
  for (let i = 1; i < ordered.length; i++) {
    if (previousOf(p, ordered[i]!) !== ordered[i - 1]) {
      return err('Otaczające oczka nie występują po sobie.');
    }
  }

  const id = `s${p.nextOrder}`;
  const stitch: Stitch = { id, type: 'hole', layer: p.stitches[surrounding[0]].layer, order: p.nextOrder, surroundingNodes: surrounding };
  const edges: Edge[] = [
    ...p.edges,
    ...ordered.map((s): Edge => ({ kind: 'surrounding', from: id, to: s })),
  ];

  return ok({ pattern: {
    ...p,
    stitches: { ...p.stitches, [id]: stitch },
    edges,
    nextOrder: p.nextOrder + 1,
  }, id});
}
