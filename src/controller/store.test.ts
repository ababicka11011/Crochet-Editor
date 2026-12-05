import { createStore } from 'jotai';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { StitchType } from '../model';
import { serializeProject } from '../persist/projectFile';
import {
  addEdgeAtom, addVertexAtom, canRedoAtom, canUndoAtom, dirtyAtom, endMoveAtom, historyAtom,
  layoutAtom, loadProjectAtom, moveNodeAtom, newLayerAtom, newPatternAtom, patternAtom,
  recomputeLayoutAtom, redoAtom, removeLastAtom, selectedTypeAtom, setAutoLayoutAtom, statusAtom,
  toolAtom, undoAtom, engineIdAtom, createSpaceAtom,
} from './store';
import { FakeWorker } from '../utils/fake-worker';

beforeAll(() => { vi.stubGlobal('Worker', FakeWorker); });
afterAll(() => { vi.unstubAllGlobals(); });

function newStore(): Store {
  const store = createStore();
  store.set(engineIdAtom, 'smacof'); // deterministyczny silnik; domyślny "cola" nie daje dokładnych odległości
  return store;
}

type Store = ReturnType<typeof createStore>;

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

function addAt(store: Store, type: StitchType, x: number, y: number) {
  store.set(selectedTypeAtom, type);
  store.set(addVertexAtom, { x, y });
}
const pos = (store: Store, id: string) => store.get(layoutAtom).placements[id];
const pastLen = (store: Store) => store.get(historyAtom).past.length;
const ids = (store: Store) => Object.keys(store.get(patternAtom).stitches);
const distance = (store: Store, a: string, b: string) => {
  const p = pos(store, a);
  const q = pos(store, b);
  if (!p || !q) throw new Error('brak pozycji');
  return Math.hypot(p.x - q.x, p.y - q.y);
};

describe('stan początkowy', () => {
  it('jest pusty, bez historii i zmian', () => {
    const store = newStore();
    expect(ids(store)).toEqual([]);
    expect(store.get(canUndoAtom)).toBe(false);
    expect(store.get(canRedoAtom)).toBe(false);
    expect(store.get(dirtyAtom)).toBe(false);
  });
});

describe('dodawanie wierzchołków', () => {
  it('tworzy wierzchołek w klikniętym miejscu z krawędzią previous', () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    addAt(store, 'ch', 60, 0);
    const p = store.get(patternAtom);
    expect(ids(store)).toEqual(['s0', 's1']);
    expect(p.edges).toEqual([{ kind: 'previous', from: 's1', to: 's0' }]);
    expect(pos(store, 's1')).toMatchObject({ x: 60, y: 0 });
    expect(store.get(dirtyAtom)).toBe(true);
    expect(pastLen(store)).toBe(2);
  });

  it('odrzucone dodanie (pierwszy dc) nie zmienia wzoru ani historii i ustawia błąd', () => {
    const store = newStore();
    const before = store.get(patternAtom);
    addAt(store, 'dc', 0, 0);
    expect(store.get(patternAtom)).toBe(before);
    expect(pastLen(store)).toBe(0);
    expect(store.get(statusAtom).kind).toBe('error');
  });

  it('otwór ma pozycję, ale nie zmienia bieżącego wierzchołka', () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    addAt(store, 'ch', 60, 0);
    addAt(store, 'hole', 30, 40);
    expect(store.get(patternAtom).cursor).toBe('s1');
    expect(pos(store, 's2')).toMatchObject({ x: 30, y: 40 });
  });
});

describe('dodawanie krawędzi', () => {
  it('w trybie "Wierzchołki" akcja jest ignorowana', () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    addAt(store, 'ch', 60, 0);
    store.set(addEdgeAtom, { from: 's1', to: 's0' });
    expect(store.get(patternAtom).edges).toHaveLength(1);
  });

  it('insert nie zmienia bieżącego wierzchołka', () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    addAt(store, 'ch', 60, 0);
    addAt(store, 'sc', 30, -40);
    store.set(toolAtom, 'insertion');
    store.set(addEdgeAtom, { from: 's2', to: 's0' });
    const p = store.get(patternAtom);
    expect(p.edges.filter((e) => e.kind === 'insertion')).toHaveLength(1);
    expect(p.cursor).toBe('s2');
  });

  it('slip stitch przenosi bieżący wierzchołek', () => {
    const store = newStore();
    for (const x of [0, 60, 120]) addAt(store, 'ch', x, 0);
    store.set(toolAtom, 'slip-stitch');
    store.set(addEdgeAtom, { from: 's2', to: 's0' });
    expect(store.get(patternAtom).cursor).toBe('s0');
  });

  // it('surrounding łączy otwór z oczkiem brzegu', () => {
  //   const store = newStore();
  //   for (const x of [0, 60, 120]) addAt(store, 'ch', x, 0);
  //   addAt(store, 'hole', 60, 50);
  //   store.set(toolAtom, 'surrounding');
  //   store.set(addEdgeAtom, { from: 's3', to: 's0' });
  //   expect(store.get(patternAtom).edges.some((e) => e.kind === 'surrounding')).toBe(true);
  // });
  it('createSpaceAtom tworzy otwór z krawędziami surrounding', () => {
    const store = newStore();
    for (const x of [0, 60, 120]) addAt(store, 'ch', x, 0);
    store.set(createSpaceAtom, { from: 's0', to: 's2' });
    const p = store.get(patternAtom);
    expect(p.stitches['s3']?.type).toBe('hole');
    expect(p.edges.filter((e) => e.kind === 'surrounding')).toHaveLength(3);
    expect(p.cursor).toBe('s2');
  });

  it('niedozwolona krawędź zostawia wzór bez zmian i ustawia błąd', () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    addAt(store, 'ch', 60, 0);
    store.set(toolAtom, 'insertion');
    const before = store.get(patternAtom);
    const past = pastLen(store);
    store.set(addEdgeAtom, { from: 's0', to: 's1' });
    expect(store.get(patternAtom)).toBe(before);
    expect(pastLen(store)).toBe(past);
    expect(store.get(statusAtom).kind).toBe('error');
  });
});

describe('cofnij / ponów', () => {
  it('cofa i ponawia dodanie wierzchołka', () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    addAt(store, 'ch', 60, 0);
    store.set(undoAtom);
    expect(ids(store)).toEqual(['s0']);
    expect(store.get(canRedoAtom)).toBe(true);
    store.set(redoAtom);
    expect(ids(store)).toEqual(['s0', 's1']);
    expect(store.get(canRedoAtom)).toBe(false);
  });

  it('nowa akcja po cofnięciu kasuje gałąź "ponów"', () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    addAt(store, 'ch', 60, 0);
    store.set(undoAtom);
    addAt(store, 'ch', 0, 50);
    expect(store.get(canRedoAtom)).toBe(false);
  });

  it('cofnięcie na pustej historii nic nie robi', () => {
    const store = newStore();
    store.set(undoAtom);
    store.set(redoAtom);
    expect(ids(store)).toEqual([]);
  });
});

describe('przeciąganie wierzchołka', () => {
  it('cały gest to jeden krok historii, a cofnięcie przywraca pozycję', () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    addAt(store, 'ch', 60, 0);
    const before = pastLen(store);
    store.set(moveNodeAtom, { id: 's0', x: 5, y: 5 });
    store.set(moveNodeAtom, { id: 's0', x: 10, y: 10 });
    store.set(moveNodeAtom, { id: 's0', x: 20, y: 20 });
    expect(pastLen(store)).toBe(before);
    store.set(endMoveAtom);
    expect(pastLen(store)).toBe(before + 1);
    expect(pos(store, 's0')).toMatchObject({ x: 20, y: 20 });
    store.set(undoAtom);
    expect(pos(store, 's0')).toMatchObject({ x: 0, y: 0 });
  });

  it('zakończenie bez ruchu nie dodaje kroku historii', () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    const before = pastLen(store);
    store.set(endMoveAtom);
    expect(pastLen(store)).toBe(before);
  });
});

describe('usuwanie, warstwy, nowy wzór', () => {
  it('"Usuń ostatni" usuwa najnowszy wierzchołek, a na pustym wzorze zgłasza błąd', () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    addAt(store, 'ch', 60, 0);
    store.set(removeLastAtom);
    expect(ids(store)).toEqual(['s0']);
    store.set(removeLastAtom);
    expect(ids(store)).toEqual([]);
    store.set(removeLastAtom);
    expect(store.get(statusAtom).kind).toBe('error');
  });

  it('nowa warstwa jest przypisywana kolejnym wierzchołkom', () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    store.set(newLayerAtom);
    addAt(store, 'ch', 0, 50);
    expect(store.get(patternAtom).currentLayer).toBe(2);
    expect(store.get(patternAtom).stitches['s1']?.layer).toBe(2);
  });

  it('nowy wzór czyści stan, ale można go cofnąć', () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    store.set(newPatternAtom);
    expect(ids(store)).toEqual([]);
    expect(store.get(dirtyAtom)).toBe(false);
    store.set(undoAtom);
    expect(ids(store)).toEqual(['s0']);
  });
});

describe('zapis i wczytanie (integracja z persist)', () => {
  it('odtwarza wzór i ręczne pozycje w nowej sesji', () => {
    const a = newStore();
    addAt(a, 'ch', 0, 0);
    addAt(a, 'ch', 60, 10);
    addAt(a, 'sc', 30, -40);
    a.set(toolAtom, 'insertion');
    a.set(addEdgeAtom, { from: 's2', to: 's0' });
    const text = serializeProject(a.get(patternAtom), a.get(layoutAtom));

    const b = newStore();
    b.set(loadProjectAtom, text);
    expect(b.get(patternAtom)).toEqual(a.get(patternAtom));
    expect(b.get(layoutAtom).placements).toEqual(a.get(layoutAtom).placements);
    expect(b.get(dirtyAtom)).toBe(false);
  });

  it('uszkodzony plik nie zmienia bieżącego wzoru i ustawia błąd', () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    const before = store.get(patternAtom);
    const past = pastLen(store);
    store.set(loadProjectAtom, '{ to nie jest json');
    expect(store.get(patternAtom)).toBe(before);
    expect(pastLen(store)).toBe(past);
    expect(store.get(statusAtom).kind).toBe('error');
  });
});

describe('układ automatyczny', () => {
  it('wyłączony: pozycje zostają tam, gdzie kliknięto', async () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    addAt(store, 'ch', 10, 0);
    await tick();
    expect(distance(store, 's0', 's1')).toBeCloseTo(10, 5);
  });

  it('włączony: po każdej akcji układ dąży do odległości docelowej, bez dodatkowych kroków historii', async () => {
    const store = newStore();
    store.set(setAutoLayoutAtom, true);
    addAt(store, 'ch', 0, 0);
    await tick();
    addAt(store, 'ch', 10, 0);
    await tick();
    expect(distance(store, 's0', 's1')).toBeCloseTo(50, 0);
    expect(pastLen(store)).toBe(2);
  });

  it('włączenie checkboxa przelicza istniejący układ od razu', async () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    addAt(store, 'ch', 10, 0);
    const past = pastLen(store);
    store.set(setAutoLayoutAtom, true);
    await tick();
    expect(distance(store, 's0', 's1')).toBeCloseTo(50, 0);
    expect(pastLen(store)).toBe(past);
  });

  it('ręczne "Rozmieść automatycznie" dodaje jeden krok historii', async () => {
    const store = newStore();
    addAt(store, 'ch', 0, 0);
    addAt(store, 'ch', 10, 0);
    const past = pastLen(store);
    await store.set(recomputeLayoutAtom);
    expect(pastLen(store)).toBe(past + 1);
    expect(distance(store, 's0', 's1')).toBeCloseTo(50, 0);
    expect(store.get(statusAtom).kind).toBe('ok');
    store.set(undoAtom);
    expect(distance(store, 's0', 's1')).toBeCloseTo(10, 5);
  });
});
