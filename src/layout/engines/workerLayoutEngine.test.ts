import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LayoutResult } from '../../contracts/Layout';
import { buildPattern, layoutOf } from '../../utils/test-utils';
import type { LayoutRequest, LayoutResponse } from './workerLayoutEngine';

// setup.ts podmienia ten moduł dla pozostałych testów - tutaj testujemy prawdziwy
vi.unmock('./workerLayoutEngine.ts');

/** Atrapa Web Workera: zapisuje wiadomości, odpowiedzi i błędy wywołuje test. */
class FakeWorker {
  static instances: FakeWorker[] = [];
  static failOnCreate = false;

  posted: LayoutRequest[] = [];
  terminated = false;
  throwOnPost: Error | null = null;
  onmessage: ((ev: MessageEvent<LayoutResponse>) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;

  constructor() {
    if (FakeWorker.failOnCreate) throw new Error('Worker is not supported');
    FakeWorker.instances.push(this);
  }

  postMessage(msg: LayoutRequest) {
    if (this.throwOnPost) throw this.throwOnPost;
    this.posted.push(msg);
  }

  terminate() {
    this.terminated = true;
  }

  /** Odpowiedź workera na żądanie o danym id. */
  respond(requestId: number, result: LayoutResult) {
    this.onmessage?.({ data: { requestId, result, computeMs: 1 } } as MessageEvent<LayoutResponse>);
  }

  /** Błąd wewnątrz workera (np. wyjątek przy imporcie modułu). */
  fail(message: string) {
    this.onerror?.({ message, preventDefault: () => {} } as ErrorEvent);
  }
}

const OK: LayoutResult = { ok: true, layout: layoutOf({ s0: [0, 0] }) };
const pattern = buildPattern('ch', 'ch');

/** Świeży moduł - nowa instancja layoutWorker dla każdego testu. */
async function load() {
  vi.resetModules();
  return import('./workerLayoutEngine');
}

const lastWorker = () => FakeWorker.instances.at(-1)!;

beforeEach(() => {
  FakeWorker.instances = [];
  FakeWorker.failOnCreate = false;
  vi.stubGlobal('Worker', FakeWorker);
  vi.spyOn(console, 'log').mockImplementation(() => {});   // pomiar czasu w onmessage
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('WorkerLayoutEngine', () => {
  it('przechowuje id i nazwę', async () => {
    const { WorkerLayoutEngine } = await load();
    const e = new WorkerLayoutEngine('smacof', 'SMACOF');
    expect(e.id).toBe('smacof');
    expect(e.name).toBe('SMACOF');
  });

  it('wysyła do workera id silnika, wzór i opcje', async () => {
    const { WorkerLayoutEngine } = await load();
    const previous = layoutOf({ s0: [1, 2] });
    void new WorkerLayoutEngine('cola', 'WebCoLa').computeLayout(pattern, { previous });

    expect(lastWorker().posted).toEqual([
      { requestId: 0, engineId: 'cola', pattern, options: { previous }, geometry: {} },
    ]);
  });

  it('zwraca wynik z odpowiedzi workera', async () => {
    const { WorkerLayoutEngine } = await load();
    const promise = new WorkerLayoutEngine('smacof', 'SMACOF').computeLayout(pattern);
    lastWorker().respond(0, OK);
    await expect(promise).resolves.toEqual(OK);
  });

  it('dopasowuje odpowiedzi po requestId, niezależnie od kolejności', async () => {
    const { WorkerLayoutEngine } = await load();
    const e = new WorkerLayoutEngine('smacof', 'SMACOF');
    const first = e.computeLayout(pattern);
    const second = e.computeLayout(pattern);
    const err: LayoutResult = { ok: false, error: 'drugi' };

    lastWorker().respond(1, err);
    lastWorker().respond(0, OK);

    await expect(first).resolves.toEqual(OK);
    await expect(second).resolves.toEqual(err);
  });

  it('ignoruje odpowiedź na nieznane żądanie', async () => {
    const { WorkerLayoutEngine } = await load();
    const promise = new WorkerLayoutEngine('smacof', 'SMACOF').computeLayout(pattern);
    expect(() => lastWorker().respond(99, OK)).not.toThrow();
    lastWorker().respond(0, OK);
    await expect(promise).resolves.toEqual(OK);
  });
});

describe('wspólny worker', () => {
  it('jeden worker dla wielu wywołań i wielu silników', async () => {
    const { WorkerLayoutEngine } = await load();
    const a = new WorkerLayoutEngine('smacof', 'SMACOF');
    const b = new WorkerLayoutEngine('d3', 'd3-force');
    void a.computeLayout(pattern);
    void b.computeLayout(pattern);
    void a.computeLayout(pattern);

    expect(FakeWorker.instances).toHaveLength(1);
    expect(lastWorker().posted.map((m) => m.engineId)).toEqual(['smacof', 'd3', 'smacof']);
  });

  it('warmUp tworzy worker zawczasu, a obliczenie go nie tworzy ponownie', async () => {
    const { WorkerLayoutEngine, layoutWorker } = await load();
    layoutWorker.warmUp();
    expect(FakeWorker.instances).toHaveLength(1);

    void new WorkerLayoutEngine('smacof', 'SMACOF').computeLayout(pattern);
    expect(FakeWorker.instances).toHaveLength(1);
  });

  it('kolejne requestId są unikalne', async () => {
    const { WorkerLayoutEngine } = await load();
    const e = new WorkerLayoutEngine('smacof', 'SMACOF');
    for (let i = 0; i < 3; i++) void e.computeLayout(pattern);
    const ids = lastWorker().posted.map((m) => m.requestId);
    expect(new Set(ids).size).toBe(3);
  });
});

describe('błędy', () => {
  it('brak obsługi workerów: wynik z błędem zamiast wyjątku', async () => {
    FakeWorker.failOnCreate = true;
    const { WorkerLayoutEngine } = await load();
    const res = await new WorkerLayoutEngine('smacof', 'SMACOF').computeLayout(pattern);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain('Nie udało się uruchomić workera');
  });

  it('danych nie da się wysłać (DataCloneError): błąd, żądanie nie czeka', async () => {
    const { WorkerLayoutEngine, layoutWorker } = await load();
    layoutWorker.warmUp();
    lastWorker().throwOnPost = new Error('DataCloneError');

    const res = await new WorkerLayoutEngine('smacof', 'SMACOF').computeLayout(pattern);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain('Nie udało się wysłać danych');
  });

  it('błąd workera kończy wszystkie oczekujące żądania błędem i zamyka worker', async () => {
    const { WorkerLayoutEngine } = await load();
    const e = new WorkerLayoutEngine('smacof', 'SMACOF');
    const first = e.computeLayout(pattern);
    const second = e.computeLayout(pattern);
    const worker = lastWorker();

    worker.fail('import nie powiódł się');

    for (const res of await Promise.all([first, second])) {
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain('import nie powiódł się');
    }
    expect(worker.terminated).toBe(true);
  });

  it('nieczytelna odpowiedź (messageerror) też kończy żądania błędem', async () => {
    const { WorkerLayoutEngine } = await load();
    const promise = new WorkerLayoutEngine('smacof', 'SMACOF').computeLayout(pattern);
    lastWorker().onmessageerror?.();
    const res = await promise;
    expect(res.ok).toBe(false);
  });

  it('po błędzie następne obliczenie tworzy nowy worker i działa', async () => {
    const { WorkerLayoutEngine } = await load();
    const e = new WorkerLayoutEngine('smacof', 'SMACOF');
    void e.computeLayout(pattern);
    lastWorker().fail('awaria');

    const promise = e.computeLayout(pattern);
    expect(FakeWorker.instances).toHaveLength(2);
    const fresh = lastWorker();
    fresh.respond(fresh.posted[0]!.requestId, OK);
    await expect(promise).resolves.toEqual(OK);
  });

  it('spóźniona odpowiedź starego workera po błędzie jest ignorowana', async () => {
    const { WorkerLayoutEngine } = await load();
    const e = new WorkerLayoutEngine('smacof', 'SMACOF');
    const promise = e.computeLayout(pattern);
    const old = lastWorker();
    old.fail('awaria');
    await promise;

    expect(() => old.respond(0, OK)).not.toThrow();
  });
});