import { ENGINES } from '../contracts/Layout';
import type { LayoutRequest, LayoutResponse } from './workerLayoutEngine';
import type { LayoutResult } from '../contracts/Layout';

// tsconfig ma lib "DOM", w którym `self` to Window (postMessage wymaga targetOrigin)
const ctx = self as unknown as Worker;

ctx.onmessage = async (ev: MessageEvent<LayoutRequest>) => {
  const { requestId, engineId, pattern, options } = ev.data;
  const engine = ENGINES.find((e) => e.id === engineId);

  console.log('worker:', engineId, 'window' in self ? 'WĄTEK GŁÓWNY' : 'worker');

  let result: LayoutResult;
  if (!engine) {
    result = { ok: false, error: `Nieznany silnik: ${engineId}` };
  } else {
    try {
      result = await engine.computeLayout(pattern, options);
    } catch (e) {
      result = { ok: false, error: String(e) };
    }
  }

  const response: LayoutResponse = { requestId, result };
  ctx.postMessage(response);
};