import { createStore } from 'jotai';
import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import type { StitchType } from '../model';
import { serializeProject } from '../persist/projectFile';
import {
  addEdgeAtom, addVertexAtom, canRedoAtom, canUndoAtom, dirtyAtom, endMoveAtom, historyAtom,
  layoutAtom, loadProjectAtom, moveNodeAtom, newLayerAtom, newPatternAtom, patternAtom,
  recomputeLayoutAtom, redoAtom, removeLastAtom, selectedTypeAtom, setAutoLayoutAtom, statusAtom,
  toolAtom, undoAtom, engineIdAtom, createSpaceAtom, selectEngineAtom, engineAtom, engineListAtom
} from './store';
import { FakeWorker } from '../utils/fake-worker';
import { DEFAULT_ENGINE_ID, ENGINES, type LayoutResult } from '../contracts/Layout';
import { WorkerLayoutEngine } from '../layout/engines/workerLayoutEngine';
import { layoutOf } from '../utils/test-utils';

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

describe('silniki układu', () => {
  /** Obietnica rozwiązywana ręcznie - do symulowania obliczeń, które kończą się później. */
  function deferred<T>() {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((r) => { resolve = r; });
    return { promise, resolve };
  }

  const otherEngineId = () => ENGINES.find((e) => e.id !== DEFAULT_ENGINE_ID)!.id;

  afterEach(() => vi.restoreAllMocks());

  it('w rejestrze są co najmniej dwa silniki (założenie testów zmiany silnika)', () => {
    expect(ENGINES.length).toBeGreaterThanOrEqual(2);
  });

  describe('recomputeLayoutAtom i relayoutAtom', () => {
    it('przeliczenie zlecone tuż po zmianie silnika nie jest odrzucane', async () => {
      const first = deferred<LayoutResult>();
      const second = deferred<LayoutResult>();
      vi.spyOn(WorkerLayoutEngine.prototype, 'computeLayout')
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise);
      const store = createStore();
      addAt(store, 'ch', 0, 0);
      addAt(store, 'ch', 10, 0);

      store.set(selectEngineAtom, otherEngineId());          // A
      const recompute = store.set(recomputeLayoutAtom);      // B
      first.resolve({ ok: true, layout: layoutOf({ s0: [0, 0], s1: [30, 0] }) });
      second.resolve({ ok: true, layout: layoutOf({ s0: [0, 0], s1: [50, 0] }) });
      await recompute;

      expect(store.get(statusAtom).text).toBe('Układ przeliczony.');
      expect(distance(store, 's0', 's1')).toBeCloseTo(50, 5);
    });

    it('„Rozmieść automatycznie”: wynik dla wzoru zmienionego w trakcie jest odrzucany', async () => {
      const pending = deferred<LayoutResult>();
      vi.spyOn(WorkerLayoutEngine.prototype, 'computeLayout').mockReturnValueOnce(pending.promise);
      const store = createStore();
      addAt(store, 'ch', 0, 0);
      addAt(store, 'ch', 10, 0);

      const recompute = store.set(recomputeLayoutAtom);       // obliczenia trwają
      expect(store.get(statusAtom).kind).toBe('busy');

      addAt(store, 'ch', 20, 0);                              // w międzyczasie nowa akcja
      const past = pastLen(store);
      const present = store.get(historyAtom).present;

      pending.resolve({ ok: true, layout: layoutOf({ s0: [500, 500], s1: [600, 500] }) });
      await recompute;

      expect(store.get(statusAtom)).toEqual({
        kind: 'ok', text: 'Wzór zmieniono w trakcie - wynik odrzucono.',
      });
      expect(store.get(historyAtom).present).toBe(present);   // stan bez zmian
      expect(pastLen(store)).toBe(past);                      // brak nowego kroku historii
      expect(pos(store, 's0')).toMatchObject({ x: 0, y: 0 });
      expect(ids(store)).toEqual(['s0', 's1', 's2']);         // dodane oczko zostało
    });

    it('„Rozmieść automatycznie”: wynik jest odrzucany także po ręcznym przesunięciu oczka', async () => {
      const pending = deferred<LayoutResult>();
      vi.spyOn(WorkerLayoutEngine.prototype, 'computeLayout').mockReturnValueOnce(pending.promise);
      const store = createStore();
      addAt(store, 'ch', 0, 0);
      addAt(store, 'ch', 10, 0);

      const recompute = store.set(recomputeLayoutAtom);
      store.set(moveNodeAtom, { id: 's1', x: 40, y: 15 });
      store.set(endMoveAtom);

      pending.resolve({ ok: true, layout: layoutOf({ s0: [0, 0], s1: [50, 0] }) });
      await recompute;

      expect(store.get(statusAtom).text).toBe('Wzór zmieniono w trakcie - wynik odrzucono.');
      expect(pos(store, 's1')).toMatchObject({ x: 40, y: 15 });   // przesunięcie nie zostało nadpisane
    });
  });

  describe('engineListAtom i engineIdAtom', () => {
    it('lista zawiera id i nazwy wszystkich silników w kolejności rejestru', () => {
      const store = createStore();
      expect(store.get(engineListAtom)).toEqual(ENGINES.map(({ id, name }) => ({ id, name })));
    });

    it('domyślnie wybrany jest silnik domyślny', () => {
      expect(createStore().get(engineIdAtom)).toBe(DEFAULT_ENGINE_ID);
    });
  });

  describe('engineAtom', () => {
    it('zwraca silnik o wybranym id i nazwie z rejestru', () => {
      const store = createStore();
      const id = otherEngineId();
      store.set(engineIdAtom, id);
      const engine = store.get(engineAtom);
      expect(engine.id).toBe(id);
      expect(engine.name).toBe(ENGINES.find((e) => e.id === id)!.name);
    });

    it('dla tego samego id zwraca ten sam obiekt', () => {
      const store = createStore();
      const a = store.get(engineAtom);
      store.set(engineIdAtom, otherEngineId());
      store.set(engineIdAtom, DEFAULT_ENGINE_ID);
      expect(store.get(engineAtom)).toBe(a);
    });

    it('nieznane id: pierwszy silnik z rejestru', () => {
      const store = createStore();
      store.set(engineIdAtom, 'nie-ma-takiego');
      expect(store.get(engineAtom).id).toBe(ENGINES[0]!.id);
    });
  });

  describe('selectEngineAtom', () => {
    it('zmienia wybrany silnik', () => {
      const store = createStore();
      store.set(selectEngineAtom, otherEngineId());
      expect(store.get(engineIdAtom)).toBe(otherEngineId());
    });

    it('przelicza układ nowym silnikiem, bez nowego kroku historii', async () => {
      const spy = vi.spyOn(WorkerLayoutEngine.prototype, 'computeLayout');
      const store = createStore();
      addAt(store, 'ch', 0, 0);
      addAt(store, 'ch', 10, 0);
      const past = pastLen(store);

      store.set(selectEngineAtom, otherEngineId());
      await tick();

      expect(spy).toHaveBeenCalledTimes(1);
      expect((spy.mock.contexts[0] as WorkerLayoutEngine).id).toBe(otherEngineId());
      expect(distance(store, 's0', 's1')).not.toBeCloseTo(10, 0);   // układ przeliczony
      expect(pastLen(store)).toBe(past);
    });

    it('wybór tego samego silnika nic nie robi', async () => {
      const spy = vi.spyOn(WorkerLayoutEngine.prototype, 'computeLayout');
      const store = createStore();
      addAt(store, 'ch', 0, 0);
      const status = store.get(statusAtom);

      store.set(selectEngineAtom, DEFAULT_ENGINE_ID);
      await tick();

      expect(spy).not.toHaveBeenCalled();
      expect(store.get(statusAtom)).toBe(status);
    });

    it('błąd silnika: komunikat w statusie, układ bez zmian', async () => {
      vi.spyOn(WorkerLayoutEngine.prototype, 'computeLayout')
        .mockResolvedValueOnce({ ok: false, error: 'silnik nie działa' });
      const store = createStore();
      addAt(store, 'ch', 0, 0);
      addAt(store, 'ch', 10, 0);

      store.set(selectEngineAtom, otherEngineId());
      await tick();

      expect(store.get(statusAtom)).toMatchObject({ kind: 'error', text: 'silnik nie działa' });
      expect(distance(store, 's0', 's1')).toBeCloseTo(10, 5);
    });

    it('wynik dla wzoru zmienionego w trakcie obliczeń jest odrzucany', async () => {
      const pending = deferred<LayoutResult>();
      vi.spyOn(WorkerLayoutEngine.prototype, 'computeLayout').mockReturnValueOnce(pending.promise);
      const store = createStore();
      addAt(store, 'ch', 0, 0);
      addAt(store, 'ch', 10, 0);

      store.set(selectEngineAtom, otherEngineId());   // obliczenia trwają
      addAt(store, 'ch', 20, 0);                      // w międzyczasie nowa akcja
      pending.resolve({ ok: true, layout: layoutOf({ s0: [500, 500], s1: [600, 500] }) });
      await tick();

      expect(pos(store, 's0')).toMatchObject({ x: 0, y: 0 });   // spóźniony wynik nie nadpisał stanu
      expect(ids(store)).toEqual(['s0', 's1', 's2']);
    });
  });
});
