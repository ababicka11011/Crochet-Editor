import { ENGINES } from '../layout/engines';
import type { LayoutRequest, LayoutResponse } from '../layout/engines/workerLayoutEngine';
import type { LayoutResult } from '../contracts/Layout';

export class FakeWorker {
  onmessage: ((ev: MessageEvent<LayoutResponse>) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;

  postMessage(msg: LayoutRequest): void {
    const { requestId, engineId } = msg;
    const pattern = structuredClone(msg.pattern);
    const options = msg.options ? structuredClone(msg.options) : undefined;
    void (async () => {
      const engine = ENGINES.find((e) => e.id === engineId);
      const t0 = performance.now();
      const result: LayoutResult = engine
        ? await engine.computeLayout(pattern, options)
        : { ok: false, error: `Nieznany silnik: ${engineId}` };
      const data: LayoutResponse = { requestId, result, computeMs: performance.now() - t0 };
      this.onmessage?.({ data } as MessageEvent<LayoutResponse>);
    })();
  }

  terminate(): void {}
}