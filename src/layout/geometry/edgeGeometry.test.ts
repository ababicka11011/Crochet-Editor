import { describe, expect, it } from 'vitest';
import type { Edge, EdgeKind, StitchType } from '../../model';
import { edgeOffsets, edgePath, targetDistance } from './edgeGeometry';
import { STITCH_GEOMETRY } from '../../model/stitchCatalog';
import { buildPattern } from '../../utils/test-utils';

// s0 = mr, s1 = ch, s2 = sc, s3 = hdc, s4 = dc, s5 = tr, s6 = hole
const pattern = buildPattern('mr', 'ch', 'sc', 'hdc', 'dc', 'tr', 'hole');
const ID: Record<StitchType, string> = {
  mr: 's0', ch: 's1', sc: 's2', hdc: 's3', dc: 's4', tr: 's5', hole: 's6',
};
const edge = (from: string, to: string, kind: Edge['kind'] = 'previous'): Edge => ({ kind, from, to });
const dist = (kind: EdgeKind, from: StitchType, to: StitchType) =>
  targetDistance(edge(ID[from], ID[to], kind), pattern);

const width = (t: StitchType) => STITCH_GEOMETRY[t]?.baseWidth ?? 0;
const height = (t: StitchType) => STITCH_GEOMETRY[t]?.baseHeight ?? 0;

const ALL_TYPES: StitchType[] = ['mr', 'ch', 'sc', 'hdc', 'dc', 'tr', 'hole'];
const SIDE_KINDS: EdgeKind[] = ['previous', 'slip-stitch'];
const MIN_DISTANCE = 0.5;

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

describe('targetDistance', () => {
  it('wzór testowy ma oczekiwane typy pod oczekiwanymi id', () => {
    for (const t of ALL_TYPES) expect(pattern.stitches[ID[t]]?.type).toBe(t);
  });

  it('surrounding bez ringa: minimum', () => {
    expect(dist('surrounding', 'sc', 'dc')).toBe(MIN_DISTANCE);
  });

  describe('previous / slip-stitch / surrounding: połowa sumy szerokości', () => {
    it.each(SIDE_KINDS)('%s: dwa oczka z geometrią', (kind) => {
      expect(dist(kind, 'sc', 'dc')).toBe(width('sc') / 2 + width('dc') / 2);
    });

    it.each(SIDE_KINDS)('%s: symetryczna względem kierunku krawędzi', (kind) => {
      expect(dist(kind, 'ch', 'tr')).toBe(dist(kind, 'tr', 'ch'));
    });

    it.each(SIDE_KINDS)('%s: oczko bez geometrii liczone jako punkt', (kind) => {
      expect(dist(kind, 'ch', 'mr')).toBe(Math.max(width('ch') / 2, MIN_DISTANCE));
    });

    it.each(SIDE_KINDS)('%s: dwa punkty - nie mniej niż minimum', (kind) => {
      expect(dist(kind, 'mr', 'hole')).toBe(MIN_DISTANCE);
    });

    it('surrounding: otwór i łańcuszek', () => {
      expect(dist('surrounding', 'hole', 'ch')).toBe(Math.max(width('ch') / 2, MIN_DISTANCE));
    });
  });

  describe('insertion: wysokość oczka wbijanego', () => {
    it.each<StitchType>(['sc', 'hdc', 'dc', 'tr'])('%s wbite w półsłupek', (type) => {
      expect(dist('insertion', type, 'sc')).toBe(height(type));
    });

    it.each<StitchType>(['sc', 'tr', 'ch', 'mr', 'hole'])('zależy tylko od dziecka (rodzic: %s)', (parent) => {
      expect(dist('insertion', 'dc', parent)).toBe(height('dc'));
    });

    it.each<StitchType>(['ch', 'mr', 'hole'])('oczko bez wysokości (%s) jako dziecko - wartość domyślna 1', (child) => {
      expect(dist('insertion', child, 'sc')).toBe(1);
    });
  });

  describe('nieistniejące oczka', () => {
    it('previous: brakujące oczka liczone jako punkty - minimum', () => {
      expect(targetDistance({ kind: 'previous', from: 'x', to: 'y' }, pattern)).toBe(MIN_DISTANCE);
    });

    it('insertion: brakujące dziecko - wartość domyślna 1', () => {
      expect(targetDistance({ kind: 'insertion', from: 'x', to: ID.sc }, pattern)).toBe(1);
    });
  });

  it('każda wartość jest dodatnia (warunek dla wag 1/d² w SMACOF)', () => {
    const kinds: EdgeKind[] = [...SIDE_KINDS, 'insertion'];
    for (const a of ALL_TYPES)
      for (const b of ALL_TYPES)
        for (const kind of kinds) expect(dist(kind, a, b)).toBeGreaterThan(0);
  });
});