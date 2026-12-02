import { describe, expect, it } from 'vitest';
import { addEdge } from '../model/pattern';
import { buildPattern, layoutOf, must } from '../utils/test-utils';
import { parseProject, serializeProject, type LoadedProject } from './projectFile';
import type { Layout } from '../contracts/Layout';
import type { Pattern } from '../model';

function sample(): { pattern: Pattern; layout: Layout} {
  const pattern = must<Pattern>(addEdge(buildPattern('ch', 'ch', 'sc'), 'insertion', 's2', 's0'));
  const layout = layoutOf({ s0: [0, 0], s1: [50, 0], s2: [25, -40] });
  return { pattern, layout };
}

/** Poprawny dokument JSON do modyfikowania w testach negatywnych. */
function doc() {
  const { pattern, layout } = sample();
  return JSON.parse(serializeProject(pattern, layout));
}

const rejects = (d: unknown) => expect(parseProject(JSON.stringify(d)).ok).toBe(false);

describe('serializeProject / parseProject', () => {
  it('zachowuje 100% danych wzoru i pozycje (NFR-R1)', () => {
    const { pattern, layout } = sample();
    const loaded = must<LoadedProject>(parseProject(serializeProject(pattern, layout)));
    expect(loaded.pattern).toEqual(pattern);
    expect(loaded.positions).toEqual({
      s0: { x: 0, y: 0 },
      s1: { x: 50, y: 0 },
      s2: { x: 25, y: -40 },
    });
  });

  it('plik bez sekcji layout daje positions = null', () => {
    const d = doc();
    delete d.layout;
    expect(must<LoadedProject>(parseProject(JSON.stringify(d))).positions).toBeNull();
  });

  it('pomija niepoprawne pozycje, resztę zachowuje', () => {
    const d = doc();
    d.layout.s0 = { x: 'a', y: 1 };
    const positions = must<LoadedProject>(parseProject(JSON.stringify(d))).positions;
    expect(positions?.['s0']).toBeUndefined();
    expect(positions?.['s1']).toEqual({ x: 50, y: 0 });
  });

  it('zapisuje otwór i krawędź surrounding', () => {
    const pattern = must<Pattern>(addEdge(buildPattern('ch', 'hole'), 'surrounding', 's1', 's0'));
    const loaded = must<LoadedProject>(parseProject(serializeProject(pattern, layoutOf({ s0: [0, 0], s1: [0, 50] }))));
    expect(loaded.pattern).toEqual(pattern);
  });
});

describe('parseProject: niepoprawne pliki nigdy nie powodują awarii (NFR-R2)', () => {
  it('odrzuca śmieci i niepełne dokumenty bez wyjątku', () => {
    for (const text of ['', '{', 'null', '[]', '{}', '123', '"x"', '{"version":"1.1"}', '{"version":"1.1","pattern":null}']) {
      expect(() => parseProject(text)).not.toThrow();
      expect(parseProject(text).ok).toBe(false);
    }
  });

  it('odrzuca nieobsługiwaną wersję', () => {
    const d = doc();
    d.version = '0.9';
    rejects(d);
  });

  it('odrzuca nieznany typ wierzchołka', () => {
    const d = doc();
    d.pattern.stitches[0].type = 'xyz';
    rejects(d);
  });

  it('odrzuca niecałkowitą warstwę lub kolejność', () => {
    const a = doc();
    a.pattern.stitches[0].layer = 1.5;
    rejects(a);
    const b = doc();
    b.pattern.nextOrder = 'x';
    rejects(b);
  });

  it('odrzuca krawędź do nieistniejącego wierzchołka lub nieznanego rodzaju', () => {
    const a = doc();
    a.pattern.edges[0].to = 'nie-ma';
    rejects(a);
    const b = doc();
    b.pattern.edges[0].kind = 'dziwna';
    rejects(b);
  });

  it('odrzuca bieżący wierzchołek spoza wzoru', () => {
    const d = doc();
    d.pattern.cursor = 'nie-ma';
    rejects(d);
  });

  it('pozwala na pusty wzór z cursor = null', () => {
    const d = doc();
    d.pattern = { stitches: [], edges: [], cursor: null, currentLayer: 1, nextOrder: 0 };
    expect(parseProject(JSON.stringify(d)).ok).toBe(true);
  });
});
