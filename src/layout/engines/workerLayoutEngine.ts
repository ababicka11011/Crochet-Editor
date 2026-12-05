import type { Pattern } from '../../model';
import type { LayoutEngine, LayoutOptions, LayoutResult } from '../../contracts/Layout';

export interface LayoutRequest {
  requestId: number;
  engineId: string;
  pattern: Pattern;
  options?: LayoutOptions;
}

export interface LayoutResponse {
  requestId: number;
  result: LayoutResult;
  computeMs: number;
}

/**
 * Silnik układu liczący w Web Workerze. Implementuje LayoutEngine, więc kontroler
 * używa go tak samo jak silnika wywoływanego bezpośrednio.
 * Worker jest tworzony przy pierwszym wywołaniu i odtwarzany po błędzie lub przerwaniu.
 */
class LayoutWorkerClient {
  private worker: Worker | null = null;
  private nextRequestId = 0;
  private pending = new Map<number, (r: LayoutResult) => void>();
  private t0 = 0;

  /** Tworzy worker zawczasu, żeby pierwsze obliczenie nie płaciło za wczytanie modułów. */
  warmUp(): void {
    this.ensureWorker();
  }

  // compute(engineId: string, pattern: Pattern, options?: LayoutOptions): Promise<LayoutResult> {
  //   const worker = this.ensureWorker();
  //   const requestId = this.nextRequestId++;

  //   return new Promise((resolve) => {
  //     this.pending.set(requestId, resolve);
  //     try {
  //       const msg: LayoutRequest = { requestId, engineId, pattern, options };
  //       this.t0 = performance.now();
  //       worker.postMessage(msg);
  //     } catch (e) {
  //       // DataCloneError - w danych jest coś, czego nie da się skopiować do workera
  //       this.pending.delete(requestId);
  //       resolve({ ok: false, error: `Nie udało się wysłać danych do workera: ${String(e)}` });
  //     }
  //   });
  // }
  compute(engineId: string, pattern: Pattern, options?: LayoutOptions): Promise<LayoutResult> {
    return new Promise((resolve) => {
      let requestId = -1;
      try {
        const worker = this.ensureWorker();
        requestId = this.nextRequestId++;
        this.pending.set(requestId, resolve);
        const msg: LayoutRequest = { requestId, engineId, pattern, options };
        this.t0 = performance.now();
        worker.postMessage(msg);
      } catch (e) {
        this.pending.delete(requestId);
        resolve({ ok: false, error: `Nie udało się uruchomić obliczeń w workerze: ${String(e)}` });
      }
    });
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;

    const w = new Worker(new URL('../layout.worker.ts', import.meta.url), { type: 'module' });

    w.onmessage = (ev: MessageEvent<LayoutResponse>) => {
      const resolve = this.pending.get(ev.data.requestId);
      if (!resolve) return;               // odpowiedź na przerwane żądanie
      this.pending.delete(ev.data.requestId);
      resolve(ev.data.result);
      const total = performance.now() - this.t0;
      console.log(`całość ${total.toFixed(1)} ms, liczenie ${ev.data.computeMs.toFixed(1)} ms, narzut ${(total - ev.data.computeMs).toFixed(1)} ms`);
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

/** Wspólna instancja dla całej aplikacji. */
export const layoutWorker = new LayoutWorkerClient();

/** Silnik układu liczący we wspólnym workerze. Obiekt jest lekki - tylko id i nazwa. */
export class WorkerLayoutEngine implements LayoutEngine {
  readonly id: string;
  readonly name: string;

  constructor(id: string, name: string) {
    this.id = id;
    this.name = name;
  }

  computeLayout(pattern: Pattern, options?: LayoutOptions): Promise<LayoutResult> {
    return layoutWorker.compute(this.id, pattern, options);
  }
}