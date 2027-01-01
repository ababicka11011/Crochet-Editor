import type { LayoutEngine, LayoutResult } from '../contracts/Layout';
import type { LayoutRequest, LayoutResponse } from './engines/workerLayoutEngine';
import { applyGeometry } from '../model/stitchCatalog';

/** Obsługa jednego żądania układu - bez zależności od środowiska workera. */
export async function handleLayoutRequest(
  req: LayoutRequest,
  engines: readonly LayoutEngine[],
): Promise<LayoutResponse> {
  const engine = engines.find((e) => e.id === req.engineId);
  if (!engine) {
    return { requestId: req.requestId, result: { ok: false, error: `Nieznany silnik: ${req.engineId}` }, computeMs: 0 };
  }
  if (req.geometry) applyGeometry(req.geometry); // worker ma własną kopię modułów, więc dostaje zmiany z żądaniem
  const t0 = performance.now();
  let result: LayoutResult;
  try {
    result = await engine.computeLayout(req.pattern, req.options);
  } catch (e) {
    result = { ok: false, error: String(e) };
  }
  return { requestId: req.requestId, result, computeMs: performance.now() - t0 };
}
