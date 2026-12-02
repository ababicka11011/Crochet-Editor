import { describe, expect, it } from 'vitest';
import type { LayoutEngine } from '../contracts/Layout';
import { buildPattern, layoutOf } from '../utils/test-utils';
import { handleLayoutRequest } from './handleLayoutRequest';

const pattern = buildPattern('ch', 'ch');
const layout = layoutOf({ s0: [0, 0] });

const engine = (id: string, computeLayout: LayoutEngine['computeLayout']): LayoutEngine =>
  ({ id, name: id, computeLayout });

describe('handleLayoutRequest', () => {
  it('wywołuje wskazany silnik z wzorem i opcjami, odsyła ten sam requestId', async () => {
    const calls: unknown[] = [];
    const a = engine('a', async (p, o) => { calls.push([p, o]); return { ok: true, layout }; });
    const res = await handleLayoutRequest(
      { requestId: 7, engineId: 'a', pattern, options: { previous: layout } }, [a],
    );
    expect(res.requestId).toBe(7);
    expect(res.result).toEqual({ ok: true, layout });
    expect(calls).toEqual([[pattern, { previous: layout }]]);
  });

  it('wybiera silnik po id', async () => {
    const a = engine('a', async () => ({ ok: false, error: 'a' }));
    const b = engine('b', async () => ({ ok: true, layout }));
    const res = await handleLayoutRequest({ requestId: 0, engineId: 'b', pattern }, [a, b]);
    expect(res.result.ok).toBe(true);
  });

  it('nieznany silnik: błąd z jego id', async () => {
    const res = await handleLayoutRequest({ requestId: 1, engineId: 'brak', pattern }, []);
    expect(res).toMatchObject({ requestId: 1, result: { ok: false, error: 'Nieznany silnik: brak' } });
  });

  it('wyjątek silnika zamienia się w błąd', async () => {
    const bad = engine('x', async () => { throw new Error('NaN w pozycjach'); });
    const res = await handleLayoutRequest({ requestId: 2, engineId: 'x', pattern }, [bad]);
    expect(res.result.ok).toBe(false);
    if (!res.result.ok) expect(res.result.error).toContain('NaN w pozycjach');
  });

  it('błąd zwrócony przez silnik jest przekazywany bez zmian', async () => {
    const e = engine('x', async () => ({ ok: false, error: 'za duży wzór' }));
    const res = await handleLayoutRequest({ requestId: 3, engineId: 'x', pattern }, [e]);
    expect(res.result).toEqual({ ok: false, error: 'za duży wzór' });
  });

  it('computeMs to nieujemna liczba', async () => {
    const e = engine('x', async () => ({ ok: true, layout }));
    const res = await handleLayoutRequest({ requestId: 4, engineId: 'x', pattern }, [e]);
    expect(res.computeMs).toBeGreaterThanOrEqual(0);
  });
});