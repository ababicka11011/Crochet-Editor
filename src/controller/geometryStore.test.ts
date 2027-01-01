// @vitest-environment jsdom
import { createStore } from 'jotai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STITCH_GEOMETRY, applyGeometry } from '../model/stitchCatalog';
import { geometryAtom, setGeometryAtom } from './store';

const KEY = 'crochet-editor:stitch-geometry';

afterEach(() => {
  applyGeometry({});
  localStorage.clear();
});

describe('geometria oczek w store', () => {
  it('zmiana jest stosowana w algorytmach i zapisywana w localStorage', () => {
    const store = createStore();
    store.set(setGeometryAtom, { dc: { width: 1, height: 3 } });
    expect(store.get(geometryAtom)).toEqual({ dc: { width: 1, height: 3 } });
    expect(STITCH_GEOMETRY.dc?.baseHeight).toBe(3);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ dc: { width: 1, height: 3 } });
  });

  it('niepoprawne wartości są odrzucane', () => {
    const store = createStore();
    store.set(setGeometryAtom, { dc: { width: -1, height: 3 } });
    expect(store.get(geometryAtom)).toEqual({});
    expect(STITCH_GEOMETRY.dc?.baseHeight).toBe(2);
  });

  it('zapisane wartości są wczytywane przy starcie aplikacji (kolejna sesja)', async () => {
    localStorage.setItem(KEY, JSON.stringify({ dc: { width: 1, height: 3 } }));
    vi.resetModules();
    const catalog = await import('../model/stitchCatalog');
    await import('./store');
    expect(catalog.STITCH_GEOMETRY.dc?.baseHeight).toBe(3);
  });

  it('uszkodzone dane w localStorage nie psują startu', async () => {
    localStorage.setItem(KEY, '{ to nie jest json');
    vi.resetModules();
    const catalog = await import('../model/stitchCatalog');
    await import('./store');
    expect(catalog.STITCH_GEOMETRY.dc?.baseHeight).toBe(2);
  });
});
