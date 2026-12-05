import { describe, expect, it } from 'vitest';
import { emptyLayout } from '../layout/layoutUtils';
import { addEdge, emptyPattern } from '../model/pattern';
import { layerColor } from '../model/stitchCatalog';
import { buildPattern, layoutOf, must } from '../utils/test-utils';
import { exportSvg } from './exportSvg';

const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

function sample() {
  let p = buildPattern('ch', 'ch', 'ch', 'hole');
  p = must(addEdge(p, 'slip-stitch', 's2', 's0'));
  p = must(addEdge(p, 'surrounding', 's3', 's0'));
  const layout = layoutOf({ s0: [0, 0], s1: [100, 0], s2: [200, 0], s3: [100, 100] });
  return { p, layout };
}

describe('exportSvg', () => {
  it('pusty wzór daje poprawny, pusty SVG', () => {
    const svg = exportSvg(emptyPattern(), emptyLayout(), "graph");
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('viewBox="-50 -50 100 100"');
    expect(count(svg, /<circle/g)).toBe(0);
  });

  it('rysuje kółko i etykietę dla każdego wierzchołka (hole jako „h”)', () => {
    const { p, layout } = sample();
    const svg = exportSvg(p, layout, "graph");
    expect(count(svg, /<circle/g)).toBe(4);
    expect(count(svg, />ch<\/text>/g)).toBe(3);
    expect(count(svg, />h<\/text>/g)).toBe(1);
    expect(svg).toContain(`stroke="${layerColor(1)}"`);
  });

  it('rysuje wszystkie krawędzie z grotami i właściwymi stylami', () => {
    const { p, layout } = sample();
    const svg = exportSvg(p, layout, "graph");
    expect(count(svg, /marker-end=/g)).toBe(4);
    for (const k of ['previous', 'insertion', 'slip-stitch', 'surrounding']) {
      expect(svg).toContain(`id="a-${k}"`);
    }
    expect(svg).toContain('stroke-dasharray="5 3"');
    expect(svg).toContain('stroke-dasharray="2 3"');
    expect(count(svg, /stroke-dasharray="3 2"/g)).toBe(1); // obrys otworu
    expect(svg).toContain('sl st');
  });

  it('viewBox obejmuje cały graf z marginesem, niezależnie od widoku', () => {
    const { p, layout } = sample();
    expect(exportSvg(p, layout, "graph")).toContain('viewBox="-30 -30 260 160"');
  });

  it('pomija krawędzie między stykającymi się kółkami oraz wierzchołki bez pozycji', () => {
    const p = buildPattern('ch', 'ch');
    const close = exportSvg(p, layoutOf({ s0: [0, 0], s1: [10, 0] }),"graph");
    expect(count(close, /marker-end=/g)).toBe(0);
    const partial = exportSvg(p, layoutOf({ s0: [0, 0] }),"graph");
    expect(count(partial, /<circle/g)).toBe(1);
  });
});
