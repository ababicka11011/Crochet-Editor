import { atom } from 'jotai';
import type { Getter, Setter } from 'jotai';
import { type Layout, ENGINES, DEFAULT_ENGINE_ID, type LayoutResult } from '../contracts/Layout';
import type { Pattern, StitchType } from '../model';
import type { Result } from '../contracts/Result.ts';
import { finalizeLayout, layoutFromPositions, placeNewStitches } from '../layout/layoutUtils';
import { emptyLayout, withPlacement } from '../layout/layoutUtils';
import { addEdge, addVertex, createSpace, emptyPattern, removeLastStitch, startNewLayer } from '../model/pattern';
import { parseProject } from '../persist/projectFile';
import { WorkerLayoutEngine } from '../layout/engines/workerLayoutEngine';
import { stitchesBetween } from '../model/patternQueries.ts';
import { applyGeometry, sanitizeGeometry, type GeometryOverrides } from '../model/stitchCatalog';

export type Tool = 'vertex' | 'insertion' | 'slip-stitch' | 'surrounding';

export interface EngineInfo {
  id: string;
  name: string;
}

interface Snapshot { pattern: Pattern; layout: Layout }
interface History { past: Snapshot[]; present: Snapshot; future: Snapshot[] }

// Podmiana na implementację z modułu algorytmicznego (docelowo w Web Workerze).
// const engine = new ForceLayoutEngine();

export const historyAtom = atom<History>({
  past: [],
  present: { pattern: emptyPattern(), layout: emptyLayout() },
  future: [],
});
export const patternAtom = atom((get) => get(historyAtom).present.pattern);
export const layoutAtom = atom((get) => get(historyAtom).present.layout);
export const canUndoAtom = atom((get) => get(historyAtom).past.length > 0);
export const canRedoAtom = atom((get) => get(historyAtom).future.length > 0);

export const toolAtom = atom<Tool>('vertex');
export const selectedTypeAtom = atom<StitchType>('ch');
export const statusAtom = atom<{ kind: 'ok' | 'busy' | 'error'; text: string }>({
  kind: 'ok',
  text: 'Kliknij w puste miejsce, aby dodać pierwszy wierzchołek.',
});
export const dirtyAtom = atom(false);
export const autoLayoutAtom = atom(false);
/** Czy pokazywać na płótnie oznaczenia zdeformowanych oczek. */
export const showDeformationsAtom = atom(false);
export const drawSymbolsAtom = atom(false);
export const engineIdAtom = atom(DEFAULT_ENGINE_ID);
export const engineListAtom = atom<readonly EngineInfo[]>(
  ENGINES.map(({ id, name }) => ({ id, name })),
);

const engineCache = new Map<string, WorkerLayoutEngine>();

/** Aktualny silnik układu. */
export const engineAtom = atom((get) => {
  const id = get(engineIdAtom);
  let engine = engineCache.get(id);
  if (!engine) {
    const meta = ENGINES.find((e) => e.id === id) ?? ENGINES[0]!;
    engine = new WorkerLayoutEngine(meta.id, meta.name);
    engineCache.set(meta.id, engine);
  }
  return engine;
});

/** Zmiana silnika: zmienia silnik i przelicza układ */
export const selectEngineAtom = atom(null, (get, set, id: string) => {
  if (id === get(engineIdAtom)) return;
  if (!ENGINES.some((e) => e.id === id)) return void set(statusAtom, { kind: 'error', text: 'Nieznany silnik rozmieszczania.' });
  set(engineIdAtom, id);
  set(relayoutAtom);
});

const push = (h: History, next: Snapshot): History => ({
  past: [...h.past, h.present], present: next, future: [],
});

/** Numer ostatniego żądania układu - starsze wyniki są odrzucane bez komunikatu. */
let latestLayoutRequest = 0;

/** Przelicza układ bieżącego stanu bez nowego wpisu w historii. */
const relayoutAtom = atom(null, async (get, set) => {
  const token = ++latestLayoutRequest;
  const h = get(historyAtom);
  let res: LayoutResult;
  try {
    res = await get(engineAtom).computeLayout(h.present.pattern, { previous: h.present.layout });
  } catch (e) {
    return void set(statusAtom, { kind: 'error', text: String(e) });
  }
   if (token !== latestLayoutRequest) return; 
  const now = get(historyAtom);
  if (now.present !== h.present) return; // w międzyczasie kolejna akcja ma własne przeliczenie
  if (!res.ok) return void set(statusAtom, { kind: 'error', text: res.error });
  set(historyAtom, { ...now, present: { pattern: now.present.pattern, layout: res.layout } });
});

function maybeRelayout(get: Getter, set: Setter) {
  if (get(autoLayoutAtom)) void set(relayoutAtom);
}

export const setAutoLayoutAtom = atom(null, (get, set, on: boolean) => {
  set(autoLayoutAtom, on);
  maybeRelayout(get, set);
});

const GEOMETRY_KEY = 'crochet-editor:stitch-geometry';

function loadGeometry(): GeometryOverrides {
  try {
    return sanitizeGeometry(JSON.parse(localStorage.getItem(GEOMETRY_KEY) ?? '{}'));
  } catch {
    return {}; // brak localStorage albo uszkodzone dane
  }
}

function saveGeometry(g: GeometryOverrides) {
  try {
    localStorage.setItem(GEOMETRY_KEY, JSON.stringify(g));
  } catch {
    /* tryb prywatny albo brak miejsca: ustawienia po prostu nie przetrwają sesji */
  }
}

const initialGeometry = loadGeometry();
applyGeometry(initialGeometry); // geometria z poprzedniej sesji obowiązuje od startu

export const geometryAtom = atom<GeometryOverrides>(initialGeometry);

export const setGeometryAtom = atom(null, (get, set, overrides: GeometryOverrides) => {
  const clean = sanitizeGeometry(overrides);
  applyGeometry(clean);
  saveGeometry(clean);
  set(geometryAtom, clean);
  // skale i obroty symboli zależą od geometrii; przeliczamy je dla bieżącego wzoru bez nowego kroku historii
  const h = get(historyAtom);
  set(historyAtom, { ...h, present: { ...h.present, layout: finalizeLayout(h.present.pattern, h.present.layout) } });
  set(statusAtom, {
    kind: 'ok',
    text: get(autoLayoutAtom)
      ? 'Zmieniono geometrię oczek.'
      : 'Zmieniono geometrię oczek. Użyj „Rozmieść automatycznie”, aby dopasować układ.',
  });
  maybeRelayout(get, set);
});

export const addVertexAtom = atom(null, (get, set, pos?: { x: number; y: number }) => {
  const h = get(historyAtom);
  const type = get(selectedTypeAtom);
  const r = addVertex(h.present.pattern, get(selectedTypeAtom));
  if (!r.ok) return void set(statusAtom, { kind: 'error', text: r.error });
  // const id = r.value.cursor;
  // if (!id) return;
  const id = `s${h.present.pattern.nextOrder}`;
  let layout: Layout;
  if (pos) {
    layout = finalizeLayout(r.value, withPlacement(h.present.layout, id, pos));
  } else {
    // const res = placeNewStitches(h.present.pattern, h.present.layout, [id]);
    const res = placeNewStitches(r.value, h.present.layout, [id]);
    if (!res.ok) return void set(statusAtom, { kind: 'error', text: res.error });
    layout = res.layout;
  }
  set(historyAtom, push(h, { pattern: r.value, layout }));
  set(dirtyAtom, true);
  set(statusAtom, {
    kind: 'ok',
    text: type === 'hole'
      ? 'Dodano otwór (bez krawędzi previous, bieżący wierzchołek bez zmian).'
      : 'Dodano wierzchołek i krawędź previous.',
  });
  maybeRelayout(get, set);
});

/** Dodaje oczko wybranego typu wbite w `targetId` - jedna zmiana w historii. */
export const addVertexIntoAtom = atom(null, (get, set, targetId: string) => {
  const h = get(historyAtom);
  const r1 = addVertex(h.present.pattern, get(selectedTypeAtom));
  if (!r1.ok) return void set(statusAtom, { kind: 'error', text: r1.error });
  const newId = r1.value.cursor!;

  const r2 = addEdge(r1.value, 'insertion', newId, targetId);
  if (!r2.ok) return void set(statusAtom, { kind: 'error', text: r2.error });

  const placed = placeNewStitches(r2.value, h.present.layout, [newId]);
  if (!placed.ok) return void set(statusAtom, { kind: 'error', text: placed.error });

  set(historyAtom, push(h, { pattern: r2.value, layout: placed.layout }));
  set(dirtyAtom, true);
  set(statusAtom, { kind: 'ok', text: 'Dodano oczko wbite w wskazane oczko.' });
  maybeRelayout(get, set);
});

export const addEdgeAtom = atom(null, (get, set, a: { from: string; to: string }) => {
  const tool = get(toolAtom);
  if (tool === 'vertex' || tool === 'surrounding') return;
  const h = get(historyAtom);
  const r = addEdge(h.present.pattern, tool, a.from, a.to);
  if (!r.ok) return void set(statusAtom, { kind: 'error', text: r.error });
  set(historyAtom, push(h, { pattern: r.value, layout: finalizeLayout(r.value, h.present.layout) }));
  set(dirtyAtom, true);
  set(statusAtom, {
    kind: 'ok',
    text: tool === 'slip-stitch'
      ? 'Slip stitch - bieżący wierzchołek zmieniony.'
      : 'Dodano krawędź insert.',
  });
  maybeRelayout(get, set);
});

// Przeciąganie wierzchołka: jedna pozycja w historii na cały gest (bez przeliczania).
let dragBase: Snapshot | null = null;

export const moveNodeAtom = atom(null, (get, set, a: { id: string; x: number; y: number }) => {
  const h = get(historyAtom);
  if (!dragBase) dragBase = h.present;
  const moved = withPlacement(h.present.layout, a.id, a);
  set(historyAtom, {
    ...h,
    present: { ...h.present, layout: finalizeLayout(h.present.pattern, moved) },
  });
});

export const endMoveAtom = atom(null, (get, set) => {
  if (!dragBase) return;
  const base = dragBase;
  dragBase = null;
  const h = get(historyAtom);
  set(historyAtom, { past: [...h.past, base], present: h.present, future: [] });
  set(dirtyAtom, true);
});

const mutate = (fn: (p: Pattern) => Result<Pattern>, message: string) =>
  atom(null, (get, set) => {
    const h = get(historyAtom);
    const r = fn(h.present.pattern);
    if (!r.ok) return void set(statusAtom, { kind: 'error', text: r.error });
    set(historyAtom, push(h, { pattern: r.value, layout: finalizeLayout(r.value, h.present.layout) }));
    set(dirtyAtom, true);
    set(statusAtom, { kind: 'ok', text: message });
    maybeRelayout(get, set);
  });

export const removeLastAtom = mutate(removeLastStitch, 'Usunięto ostatnie oczko.');
export const newLayerAtom = mutate(startNewLayer, 'Utworzono nową warstwę.');

export const newPatternAtom = atom(null, (get, set) => {
  set(historyAtom, push(get(historyAtom), { pattern: emptyPattern(), layout: emptyLayout() }));
  set(dirtyAtom, false);
  set(statusAtom, { kind: 'ok', text: 'Utworzono nowy wzór.' });
});

export const loadProjectAtom = atom(null, (get, set, text: string) => {
  const r = parseProject(text);
  if (!r.ok) return void set(statusAtom, { kind: 'error', text: r.error });
  const { pattern, positions } = r.value;
  set(historyAtom, push(get(historyAtom), { pattern, layout: layoutFromPositions(pattern, positions) }));
  set(dirtyAtom, false);
  set(statusAtom, { kind: 'ok', text: 'Wczytano projekt.' });
});

export const undoAtom = atom(null, (get, set) => {
  const h = get(historyAtom);
  const prev = h.past[h.past.length - 1];
  if (!prev) return;
  set(historyAtom, { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] });
  set(dirtyAtom, true);
});

export const redoAtom = atom(null, (get, set) => {
  const h = get(historyAtom);
  const next = h.future[0];
  if (!next) return;
  set(historyAtom, { past: [...h.past, h.present], present: next, future: h.future.slice(1) });
  set(dirtyAtom, true);
});

/** Ręczne rozmieszczenie na żądanie - osobny wpis w historii. */
export const recomputeLayoutAtom = atom(null, async (get, set) => {
  const token = ++latestLayoutRequest;
  const h = get(historyAtom);
  set(statusAtom, { kind: 'busy', text: 'Rozmieszczanie…' });
  const res = await get(engineAtom).computeLayout(h.present.pattern, { previous: h.present.layout });
  if (token !== latestLayoutRequest) return;
  if (get(historyAtom).present !== h.present) {
    return void set(statusAtom, { kind: 'ok', text: 'Wzór zmieniono w trakcie - wynik odrzucono.' });
  }
  if (!res.ok) return void set(statusAtom, { kind: 'error', text: res.error });
  set(historyAtom, push(h, { pattern: h.present.pattern, layout: res.layout }));
  set(dirtyAtom, true);
  set(statusAtom, { kind: 'ok', text: 'Układ przeliczony.' });
});

export const createSpaceAtom = atom(null, (get, set, a: { from: string; to: string }) => {
  const h = get(historyAtom);
  const chain = stitchesBetween(h.present.pattern, a.from, a.to);
  if (!chain) return void set(statusAtom, { kind: 'error', text: 'Wskazane oczka nie leżą na jednym ciągu.' });

  const r = createSpace(h.present.pattern, chain);
  if (!r.ok) return void set(statusAtom, { kind: 'error', text: r.error });

  const holeId = r.value.id;
  const placed = placeNewStitches(r.value.pattern, h.present.layout, [holeId]);
  if (!placed.ok) return void set(statusAtom, { kind: 'error', text: placed.error });

  set(historyAtom, push(h, { pattern: r.value.pattern, layout: placed.layout }));
  set(dirtyAtom, true);
  set(statusAtom, { kind: 'ok', text: `Utworzono otwór pod ${chain.length} łańcuszkami.` });
  maybeRelayout(get, set);
});