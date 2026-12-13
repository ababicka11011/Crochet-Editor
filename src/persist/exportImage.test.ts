import { describe, expect, it } from 'vitest';
import { addEdge } from '../model/pattern';
import { buildPattern, layoutOf, must } from '../utils/test-utils';
import { exportSvg } from './exportSvg';
import { MAX_PIXELS, rasterSize, svgViewBoxSize } from './exportImage';

describe('svgViewBoxSize', () => {
  it('odczytuje wymiary z viewBox (także przy ujemnym początku)', () => {
    expect(svgViewBoxSize('<svg viewBox="-30 -30 260 160" width="520">')).toEqual({ width: 260, height: 160 });
  });

  it('działa na SVG wygenerowanym przez exportSvg w obu trybach', () => {
    const p = must(addEdge(buildPattern('ch', 'ch', 'sc'), 'insertion', 's2', 's0'));
    const layout = layoutOf({ s0: [0, 0], s1: [100, 0], s2: [50, -80] });
    for (const mode of ['graph', 'symbols'] as const) {
      const size = svgViewBoxSize(exportSvg(p, layout, mode));
      expect(size.width).toBeGreaterThan(0);
      expect(size.height).toBeGreaterThan(0);
    }
  });

  it('rzuca czytelny błąd, gdy brak viewBox albo wymiary są niepoprawne', () => {
    expect(() => svgViewBoxSize('<svg width="10" height="10"></svg>')).toThrow();
    expect(() => svgViewBoxSize('<svg viewBox="0 0 0 10"></svg>')).toThrow();
  });
});

describe('rasterSize', () => {
  it('mnoży wymiary modelu przez skalę', () => {
    expect(rasterSize({ width: 260, height: 160 }, 2)).toMatchObject({ width: 520, height: 320, scale: 2 });
    expect(rasterSize({ width: 260, height: 160 }, 1)).toMatchObject({ width: 260, height: 160 });
  });

  it('zmniejsza skalę, gdy obraz przekroczyłby limit pikseli, zachowując proporcje', () => {
    const r = rasterSize({ width: 4000, height: 2000 }, 4);
    expect(r.width * r.height).toBeLessThan(MAX_PIXELS + 1);
    expect(r.scale).toBeLessThan(4);
    expect(r.width / r.height).toBeCloseTo(2, 1);
  });

  it('nigdy nie zwraca zerowego rozmiaru', () => {
    const r = rasterSize({ width: 0.2, height: 0.2 }, 1);
    expect(r.width).toBeGreaterThan(0);
    expect(r.height).toBeGreaterThan(0);
  });
});
