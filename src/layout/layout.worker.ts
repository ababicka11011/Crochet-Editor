import { ENGINES } from './engines';
import type { LayoutRequest } from './engines/workerLayoutEngine';
import { handleLayoutRequest } from './handleLayoutRequest';

const ctx = self as unknown as Worker;

ctx.onmessage = async (ev: MessageEvent<LayoutRequest>) => {
  ctx.postMessage(await handleLayoutRequest(ev.data, ENGINES));
};

// ctx.onmessage = async (ev: MessageEvent<LayoutRequest>) => {
//   const { requestId, engineId, pattern, options } = ev.data;
//   const engine = ENGINES.find((e) => e.id === engineId);
//   let computeMs = 0;

//   console.log('worker:', engineId, 'window' in self ? 'WĄTEK GŁÓWNY' : 'worker');

//   let result: LayoutResult;
//   if (!engine) {
//     result = { ok: false, error: `Nieznany silnik: ${engineId}` };
//   } else {
//     try {
//       const t0 = performance.now();
//       result = await engine.computeLayout(pattern, options);
//       computeMs = performance.now() - t0;
//     } catch (e) {
//       result = { ok: false, error: String(e) };
//     }
//   }

//   const response: LayoutResponse = { requestId, result, computeMs };
//   ctx.postMessage(response);
// };