import { afterEach, describe, expect, it } from 'vitest';
import type { LayoutEngine } from '../contracts/Layout';
import { addEdge } from '../model/pattern';
import { STITCH_GEOMETRY, applyGeometry } from '../model/stitchCatalog';
import { buildPattern, layoutOf, must } from '../utils/test-utils';
import { targetDistance } from './geometry/edgeGeometry';
import { handleLayoutRequest } from './handleLayoutRequest';
import { finalizeLayout, placeNewStitches } from './layoutUtils';

afterEach(() => applyGeometry({}));

const withInsert = () => must(addEdge(buildPattern('ch', 'ch', 'dc'), 'insertion', 's2', 's0'));

describe('algorytmy używają zmienionej geometrii', () => {
  it('docelowa długość krawędzi insert to wysokość oczka', () => {
    const edge = { kind: 'insertion' as const, from: 's2', to: 's0' };
    expect(targetDistance(edge, withInsert())).toBe(2);
    applyGeometry({ dc: { width: 1, height: 3 } });
    expect(targetDistance(edge, withInsert())).toBe(3);
  });

  it('wstępne położenie oczka wbitego zależy od jego wysokości', () => {
    applyGeometry({ dc: { width: 1, height: 3 } });
    const res = placeNewStitches(withInsert(), layoutOf({ s0: [0, 0], s1: [50, 0] }), ['s2']);
    expect(res.ok && res.layout.placements['s2']?.y).toBeCloseTo(-150, 5);
  });

  it('skala wysokości symbolu jest liczona względem nowej wysokości', () => {
    const layout = layoutOf({ s0: [0, 0], s1: [50, 0], s2: [0, -100] });
    expect(finalizeLayout(withInsert(), layout).placements['s2']?.sh).toBeCloseTo(1, 5);
    applyGeometry({ dc: { width: 1, height: 4 } });
    expect(finalizeLayout(withInsert(), layout).placements['s2']?.sh).toBeCloseTo(0.5, 5);
  });
});

describe('worker', () => {
  it('stosuje geometrię przesłaną w żądaniu', async () => {
    let seen = 0;
    const engine = {
      id: 'x',
      name: 'x',
      computeLayout: async () => {
        seen = STITCH_GEOMETRY.dc?.baseHeight ?? 0;
        return { ok: true, layout: layoutOf({}) };
      },
    } as unknown as LayoutEngine;
    await handleLayoutRequest(
      { requestId: 1, engineId: 'x', pattern: buildPattern('ch'), geometry: { dc: { width: 1, height: 5 } } },
      [engine],
    );
    expect(seen).toBe(5);
  });
});
