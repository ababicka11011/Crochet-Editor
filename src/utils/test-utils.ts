import type { Pattern, StitchType } from '../model';
import type { Layout } from '../contracts/Layout';
import type { Result } from '../contracts/Result';
import { emptyLayout, withPlacement } from '../layout/layoutUtils';
import { addVertex, emptyPattern } from '../model/pattern';

/** Rozpakowuje Result albo rzuca - upraszcza testy. */
export function must<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`Spodziewano się sukcesu, a jest błąd: ${r.error}`);
  return r.value;
}

/** Wzór z kolejnych wierzchołków (id: s0, s1, ...). */
export function buildPattern(...types: StitchType[]): Pattern {
  return types.reduce((p, t) => must(addVertex(p, t)), emptyPattern());
}

/** Układ z ręcznych pozycji: { s0: [x, y], ... }. */
export function layoutOf(points: Record<string, [number, number]>): Layout {
  return Object.entries(points).reduce(
    (l, [id, [x, y]]) => withPlacement(l, id, { x, y }),
    emptyLayout(),
  );
}
