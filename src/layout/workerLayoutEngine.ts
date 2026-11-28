import type { Pattern } from '../model';
import type { LayoutEngine, LayoutOptions, LayoutResult } from '../contracts/Layout';

export interface LayoutRequest {
  requestId: number;
  engineId: string;
  pattern: Pattern;
  options?: LayoutOptions;
}

export interface LayoutResponse {
  requestId: number;
  result: LayoutResult;
}

/**
 * Silnik układu liczący w Web Workerze. Implementuje LayoutEngine, więc kontroler
 * używa go tak samo jak silnika wywoływanego bezpośrednio.
 * Worker jest tworzony przy pierwszym wywołaniu i odtwarzany po błędzie lub przerwaniu.
 */
export class WorkerLayoutEngine implements LayoutEngine {
  readonly id: string;
  readonly name: string;
  private readonly cancelPrevious: boolean;

  private worker: Worker | null = null;
  private nextRequestId = 0;
  private pending = new Map<number, (r: LayoutResult) => void>();

  /**
   * @param id   id silnika z rejestru ENGINES - po nim worker wybiera implementację
   * @param cancelPrevious  nowe żądanie przerywa trwające obliczenia (terminate + nowy worker)
   */
  constructor(id: string, name: string, cancelPrevious = true) {
    this.id = id;
    this.name = name;
    this.cancelPrevious = cancelPrevious;
  }

  computeLayout(pattern: Pattern, options?: LayoutOptions): Promise<LayoutResult> {
    if (this.cancelPrevious && this.pending.size > 0) {
      this.restart('Obliczenia przerwane przez nowsze żądanie.');
    }
    const worker = this.ensureWorker();
    const requestId = this.nextRequestId++;

    return new Promise((resolve) => {
      this.pending.set(requestId, resolve);
      try {
        const msg: LayoutRequest = { requestId, engineId: this.id, pattern, options };
        worker.postMessage(msg);
      } catch (e) {
        // DataCloneError - w danych jest coś, czego nie da się skopiować do workera
        this.pending.delete(requestId);
        resolve({ ok: false, error: `Nie udało się wysłać danych do workera: ${String(e)}` });
      }
    });
  }

  /** Zamyka worker (np. przy zmianie silnika). Oczekujące żądania kończą się błędem. */
  dispose(): void {
    this.restart('Silnik został zamknięty.');
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;

    const w = new Worker(new URL('./layout.worker.ts', import.meta.url), { type: 'module' });

    w.onmessage = (ev: MessageEvent<LayoutResponse>) => {
      const resolve = this.pending.get(ev.data.requestId);
      if (!resolve) return;               // odpowiedź na przerwane żądanie
      this.pending.delete(ev.data.requestId);
      resolve(ev.data.result);
    };
    w.onerror = (ev) => {
      ev.preventDefault();                // nie wypisuj drugi raz w konsoli
      this.restart(`Błąd workera: ${ev.message}`);
    };
    w.onmessageerror = () => this.restart('Nie udało się odczytać odpowiedzi workera.');

    this.worker = w;
    return w;
  }

  /** Kończy worker i rozwiązuje wszystkie oczekujące żądania błędem. */
  private restart(reason: string): void {
    this.worker?.terminate();
    this.worker = null;
    for (const resolve of this.pending.values()) resolve({ ok: false, error: reason });
    this.pending.clear();
  }
}