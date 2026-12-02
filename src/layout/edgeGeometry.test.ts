import { describe, expect, it } from 'vitest';
import type { Edge } from '../model';
import { edgeOffsets, edgePath } from './geometry/edgeGeometry';

const edge = (from: string, to: string, kind: Edge['kind'] = 'previous'): Edge => ({ kind, from, to });

describe('edgePath', () => {
  it('nie rysuje krawędzi, gdy kółka się stykają', () => {
    expect(edgePath({ x: 0, y: 0 }, { x: 30, y: 0 }, 0)).toBeNull();
    expect(edgePath({ x: 5, y: 5 }, { x: 5, y: 5 }, 0)).toBeNull();
  });

  it('prosta krawędź jest skrócona o promień (start) i promień + grot (koniec)', () => {
    const g = edgePath({ x: 0, y: 0 }, { x: 100, y: 0 }, 0);
    expect(g?.d).toBe('M14.0 0.0 Q50.0 0.0 84.0 0.0');
    expect(g?.lx).toBeCloseTo(49.5, 5);
    expect(g?.ly).toBeCloseTo(0, 5);
  });

  it('przesunięcie wygina krawędź na przeciwne strony', () => {
    const up = edgePath({ x: 0, y: 0 }, { x: 100, y: 0 }, 10);
    const down = edgePath({ x: 0, y: 0 }, { x: 100, y: 0 }, -10);
    expect(up?.ly).toBeGreaterThan(5);
    expect(down?.ly).toBeLessThan(-5);
  });
});

describe('edgeOffsets', () => {
  it('pojedyncza krawędź nie jest przesunięta', () => {
    expect(edgeOffsets([edge('s1', 's0')])[0]).toBeCloseTo(0, 5);
  });

  it('krawędzie między różnymi parami nie są przesunięte', () => {
    const o = edgeOffsets([edge('s1', 's0'), edge('s2', 's1')]);
    expect(o[0]).toBeCloseTo(0, 5);
    expect(o[1]).toBeCloseTo(0, 5);
  });

  it('dwie krawędzie tej samej pary w tym samym kierunku rozsuwają się symetrycznie', () => {
    const o = edgeOffsets([edge('s2', 's1'), edge('s2', 's1', 'insertion')]);
    expect(o[0]).not.toBe(o[1]);
    expect((o[0] ?? 0) + (o[1] ?? 0)).toBeCloseTo(0, 5);
    expect(Math.abs(o[0] ?? 0)).toBeCloseTo(8, 5);
  });

  it('krawędzie w przeciwnych kierunkach dostają to samo przesunięcie (po przeciwnych stronach)', () => {
    expect(edgeOffsets([edge('s2', 's1'), edge('s1', 's2')])).toEqual([8, 8]);
  });
});
