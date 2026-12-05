import { describe, expect, it } from 'vitest';
import { buildPattern, must } from '../utils/test-utils';
import { addEdge, addVertex, emptyPattern, removeLastStitch, startNewLayer } from './pattern';
import type { Pattern } from '.';

function build(...types: Parameters<typeof addVertex>[1][]): Pattern {
  let p = emptyPattern();
  for (const t of types) {
    const r = addVertex(p, t);
    if (!r.ok) throw new Error(r.error);
    p = r.value;
  }
  return p;
}

describe('addVertex', () => {
  it('pierwszy wierzchołek musi być ch lub mr', () => {
    for (const t of ['sc', 'hdc', 'dc', 'tr', 'hole'] as const) {
      expect(addVertex(emptyPattern(), t).ok).toBe(false);
    }
    expect(addVertex(emptyPattern(), 'ch').ok).toBe(true);
    expect(addVertex(emptyPattern(), 'mr').ok).toBe(true);
  });

  it('nowy wierzchołek dostaje krawędź previous do bieżącego i staje się bieżącym', () => {
    const p = buildPattern('ch', 'ch', 'sc');
    expect(p.cursor).toBe('s2');
    expect(p.edges).toEqual([
      { kind: 'previous', from: 's1', to: 's0' },
      { kind: 'previous', from: 's2', to: 's1' },
    ]);
  });

  it('otwór (hole) nie ma previous i nie zmienia bieżącego wierzchołka', () => {
    const p = buildPattern('ch', 'ch', 'ch', 'hole');
    expect(p.cursor).toBe('s2');
    expect(p.stitches['s3']?.type).toBe('hole');
    expect(p.edges.some((e) => e.from === 's3' || e.to === 's3')).toBe(false);
    const next = must(addVertex(p, 'sc'));
    expect(next.edges.at(-1)).toEqual({ kind: 'previous', from: 's4', to: 's2' });
  });

  it('insert: odrzuca ch jako źródło i przyszły cel', () => {
    const p = build('ch', 'ch', 'sc');
    expect(addEdge(p, 'insertion', 's1', 's0').ok).toBe(false); // ch
    expect(addEdge(p, 'insertion', 's0', 's2').ok).toBe(false);
  });

  it('pozwala na dodanie wielokrotnych krawędzi insert', () => {
    const p = build('ch', 'ch', 'sc');
    const once = addEdge(p, 'insertion', 's2', 's0');
    expect(once.ok).toBe(true)
    const twice = addEdge(p, 'insertion', 's2', 's0');
    expect(twice.ok).toBe(true)
  });

  it('nowy wierzchołek dostaje numer bieżącej warstwy', () => {
    const p = must(startNewLayer(buildPattern('ch')));
    expect(must(addVertex(p, 'ch')).stitches['s1']?.layer).toBe(2);
  });

  it('nie mutuje poprzedniej wersji wzoru', () => {
    const p = buildPattern('ch', 'ch');
    addVertex(p, 'ch');
    expect(Object.keys(p.stitches)).toHaveLength(2);
    expect(p.edges).toHaveLength(1);
  });
});

describe('addEdge: insertion', () => {
  it('dodaje krawędź i nie zmienia bieżącego wierzchołka', () => {
    const p = must<Pattern>(addEdge(buildPattern('ch', 'ch', 'sc'), 'insertion', 's2', 's0'));
    expect(p.cursor).toBe('s2');
    expect(p.edges.at(-1)).toEqual({ kind: 'insertion', from: 's2', to: 's0', insertion: 'both-loops' });
  });

  it('można wbić w otwór', () => {
    const p = buildPattern('ch', 'ch', 'hole', 'dc');
    expect(addEdge(p, 'insertion', 's3', 's2').ok).toBe(true);
  });

  it('odrzuca źródło, które nie może się wbijać (ch, mr, hole)', () => {
    expect(addEdge(buildPattern('ch', 'ch'), 'insertion', 's1', 's0').ok).toBe(false);
    // nie można dodać magicznego kółka w środku wzoru
    // expect(addEdge(buildPattern('ch', 'mr'), 'insertion', 's1', 's0').ok).toBe(false);
    // hole jest zbuggowane w obecnej wersji 
    expect(addEdge(buildPattern('ch', 'ch', 'hole'), 'insertion', 's2', 's0').ok).toBe(false);
  });

  it('magiczne kółko (mr) można dodać tylko na początku wzoru', () => {
    expect(addVertex(buildPattern('ch'), 'mr').ok).toBe(false);
  });

  it('nowy wierzchołek dostaje numer bieżącej warstwy', () => {
    const p = must<Pattern>(startNewLayer(buildPattern('ch')));
    expect(must<Pattern>(addVertex(p, 'ch')).stitches['s1']?.layer).toBe(2);
  });

  it('odrzuca cel utworzony później, duplikat, pętlę i nieistniejący wierzchołek', () => {
    const p = buildPattern('ch', 'ch', 'sc');
    expect(addEdge(p, 'insertion', 's2', 's2').ok).toBe(false);
    expect(addEdge(p, 'insertion', 's2', 'nie-ma').ok).toBe(false);
    expect(addEdge(p, 'insertion', 'nie-ma', 's0').ok).toBe(false);
    // nieaktualne: krawędzie mogą być powielone
    // const once = must(addEdge(p, 'insertion', 's2', 's0'));
    // expect(addEdge(once, 'insertion', 's2', 's0').ok).toBe(false);
    const future = buildPattern('ch', 'sc', 'ch');
    expect(addEdge(future, 'insertion', 's1', 's2').ok).toBe(false);
  });

  it('dodanie wierzchołka nie mutuje poprzedniej wersji wzoru', () => {
    const p = buildPattern('ch', 'ch');
    addVertex(p, 'ch');
    expect(Object.keys(p.stitches)).toHaveLength(2);
    expect(p.edges).toHaveLength(1);
  });

  it('dodanie krawędzi nie mutuje poprzedniej wersji wzoru', () => {
    const p = buildPattern('ch', 'ch', 'sc');
    addEdge(p, 'insertion', 's2', 's0');
    expect(p.edges).toHaveLength(2);
  });
});

describe('addEdge: slip-stitch', () => {
  it('przenosi bieżący wierzchołek na cel', () => {
    const p = must<Pattern>(addEdge(buildPattern('ch', 'ch', 'ch'), 'slip-stitch', 's2', 's0'));
    expect(p.cursor).toBe('s0');
    expect(p.edges.at(-1)).toEqual({ kind: 'slip-stitch', from: 's2', to: 's0', layer: 1 });
  });

  it('startuje tylko z bieżącego wierzchołka', () => {
    expect(addEdge(buildPattern('ch', 'ch', 'ch'), 'slip-stitch', 's1', 's0').ok).toBe(false);
  });

  it('nie może prowadzić do otworu ani się dublować', () => {
    expect(addEdge(buildPattern('ch', 'ch', 'hole'), 'slip-stitch', 's1', 's2').ok).toBe(false);
    const p = must<Pattern>(addEdge(buildPattern('ch', 'ch', 'ch'), 'slip-stitch', 's2', 's0'));
    expect(addEdge(p, 'slip-stitch', 's0', 's0').ok).toBe(false);
  });

  it('po slip stitchu nowy wierzchołek łączy się previous z nowym bieżącym', () => {
    const p = must<Pattern>(addEdge(buildPattern('ch', 'ch', 'ch'), 'slip-stitch', 's2', 's0'));
    const next = must<Pattern>(addVertex(p, 'sc'));
    expect(next.edges.at(-1)).toEqual({ kind: 'previous', from: 's3', to: 's0' });
  });
});

describe('addEdge: surrounding', () => {
  it('prowadzi od otworu do wcześniejszego oczka i nie zmienia bieżącego', () => {
    const p = must<Pattern>(addEdge(buildPattern('ch', 'ch', 'ch', 'hole'), 'surrounding', 's3', 's0'));
    expect(p.cursor).toBe('s2');
    expect(p.edges.at(-1)).toEqual({ kind: 'surrounding', from: 's3', to: 's0' });
  });

  it('odrzuca źródło niebędące otworem oraz cel będący otworem', () => {
    const p = buildPattern('ch', 'hole', 'hole');
    expect(addEdge(p, 'surrounding', 's0', 's1').ok).toBe(false);
    expect(addEdge(p, 'surrounding', 's2', 's1').ok).toBe(false);
  });

  it('odrzuca oczko utworzone po otworze', () => {
    expect(addEdge(buildPattern('ch', 'hole', 'ch'), 'surrounding', 's1', 's2').ok).toBe(false);
  });

  it('odrzuca duplikat', () => {
    const p = must<Pattern>(addEdge(buildPattern('ch', 'hole'), 'surrounding', 's1', 's0'));
    expect(addEdge(p, 'surrounding', 's1', 's0').ok).toBe(false);
  });
});

describe('removeLastStitch', () => {
  it('na pustym wzorze zwraca błąd', () => {
    expect(removeLastStitch(emptyPattern()).ok).toBe(false);
  });

  it('usuwa najnowszy wierzchołek razem z jego krawędziami', () => {
    const withInsert = must<Pattern>(addEdge(buildPattern('ch', 'ch', 'sc'), 'insertion', 's2', 's0'));
    const p = must<Pattern>(removeLastStitch(withInsert));
    expect(Object.keys(p.stitches)).toEqual(['s0', 's1']);
    expect(p.edges).toEqual([{ kind: 'previous', from: 's1', to: 's0' }]);
    expect(p.cursor).toBe('s1');
  });

  // it('po slip stitchu bieżący wierzchołek (nie najnowszy) zostaje', () => {
  //   const slipped = must(addEdge(buildPattern('ch', 'ch', 'ch'), 'slip-stitch', 's2', 's0'));
  //   const p = must(removeLastStitch(slipped));
  //   expect(p.cursor).toBe('s0');
  //   expect(p.edges).toEqual([{ kind: 'previous', from: 's1', to: 's0' }]);
  // });
  it('po slip stitchu usuwa slip stitch zamiast najnowszego wierzchołka', () => {
    const slipped = must<Pattern>(addEdge(buildPattern('ch', 'ch', 'ch'), 'slip-stitch', 's2', 's0'));
    const p = must<Pattern>(removeLastStitch(slipped));
    expect(p.cursor).toBe('s2');
    expect(p.edges).toEqual([{ kind: 'previous', from: 's1', to: 's0' }, { kind: 'previous', from: 's2', to: 's1' }]);
    expect(Object.keys(p.stitches)).toEqual(['s0', 's1', 's2']);
  });

  it('usunięcie otworu nie rusza bieżącego wierzchołka i czyści surrounding', () => {
    const withHole = must<Pattern>(addEdge(buildPattern('ch', 'ch', 'hole'), 'surrounding', 's2', 's0'));
    const p = must<Pattern>(removeLastStitch(withHole));
    expect(p.cursor).toBe('s1');
    expect(p.edges).toEqual([{ kind: 'previous', from: 's1', to: 's0' }]);
  });

  it('usunięcie jedynego wierzchołka daje pusty wzór', () => {
    const p = must<Pattern>(removeLastStitch(buildPattern('ch')));
    expect(p.stitches).toEqual({});
    expect(p.cursor).toBeNull();
    expect(p.currentLayer).toBe(1);
  });

  it('nie używa ponownie numerów id', () => {
    const p = must<Pattern>(removeLastStitch(buildPattern('ch', 'ch', 'ch')));
    expect(must<Pattern>(addVertex(p, 'ch')).cursor).toBe('s3');
  });
});

describe('startNewLayer', () => {
  it('na pustym wzorze zwraca błąd', () => {
    expect(startNewLayer(emptyPattern()).ok).toBe(false);
  });

  it('zwiększa numer warstwy', () => {
    const p = buildPattern('ch');
    expect(must<Pattern>(startNewLayer(p)).currentLayer).toBe(2);
    expect(p.currentLayer).toBe(1);
  });

  it('nie pozwala na dwie puste warstwy pod rząd', () => {
    const p = must<Pattern>(startNewLayer(buildPattern('ch')));
    expect(startNewLayer(p).ok).toBe(false);
  });
});
