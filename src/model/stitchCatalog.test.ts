import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_GEOMETRY, GEOMETRY_LIMITS, STITCH_GEOMETRY, applyGeometry, getGeometryOverrides, sanitizeGeometry,
} from './stitchCatalog';

afterEach(() => applyGeometry({}));

describe('geometria oczek', () => {
  it('applyGeometry zmienia aktualną geometrię, ale nie domyślną', () => {
    applyGeometry({ dc: { width: 1.5, height: 3 } });
    expect(STITCH_GEOMETRY.dc).toMatchObject({ baseWidth: 1.5, baseHeight: 3 });
    expect(DEFAULT_GEOMETRY.dc).toMatchObject({ baseWidth: 1, baseHeight: 2 });
    expect(getGeometryOverrides()).toEqual({ dc: { width: 1.5, height: 3 } });
  });

  it('proporcje graniczne H/W skalują się razem z proporcją oczka', () => {
    applyGeometry({ dc: { width: 1, height: 4 } }); // proporcja 4 zamiast 2
    expect(STITCH_GEOMETRY.dc?.minRatio).toBeCloseTo(3.2, 5);
    expect(STITCH_GEOMETRY.dc?.maxRatio).toBeCloseTo(4.8, 5);
  });

  it('applyGeometry({}) przywraca wartości domyślne', () => {
    applyGeometry({ tr: { width: 2, height: 2 } });
    applyGeometry({});
    expect(STITCH_GEOMETRY.tr).toEqual(DEFAULT_GEOMETRY.tr);
  });

  it('nie zmienia łańcuszka (jednostka bazowa), magicznego kółka ani otworu', () => {
    applyGeometry({ ch: { width: 3, height: 3 } } as never);
    expect(STITCH_GEOMETRY.ch).toMatchObject({ baseWidth: 1, baseHeight: 0 });
    expect(STITCH_GEOMETRY.mr).toBeUndefined();
    expect(STITCH_GEOMETRY.hole).toBeUndefined();
  });
});

describe('sanitizeGeometry', () => {
  it('przepuszcza poprawne pary i odrzuca resztę', () => {
    expect(sanitizeGeometry({
      sc: { width: 1, height: 1.2 },
      dc: { width: -1, height: 3 },
      hdc: { width: 1 },
      tr: { width: 'x', height: 2 },
      ch: { width: 2, height: 2 },
    })).toEqual({ sc: { width: 1, height: 1.2 } });
  });

  it('odrzuca wartości spoza zakresu', () => {
    expect(sanitizeGeometry({ sc: { width: GEOMETRY_LIMITS.max + 1, height: 1 } })).toEqual({});
    expect(sanitizeGeometry({ sc: { width: GEOMETRY_LIMITS.min / 2, height: 1 } })).toEqual({});
  });

  it('nie wywala się na śmieciach', () => {
    for (const raw of [null, undefined, 5, 'x', [], { sc: null }]) expect(sanitizeGeometry(raw)).toEqual({});
  });
});
