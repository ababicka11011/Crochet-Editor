import { describe, expect, it } from 'vitest';
import type { Pattern } from './index';
import { addEdge } from './pattern';
import { firstStitch, nextOf, parentsOf, previousOf, siblingsOf } from './patternQueries';
import { buildPattern, must } from '../utils/test-utils';

function withInsertions(p: Pattern, ...pairs: [string, string][]): Pattern {
  return pairs.reduce((acc, [from, to]) => must(addEdge(acc, 'insertion', from, to)), p);
}

// łańcuszek s0-s1-s2, półsłupki s3, s4 wbite w s1, s5 wbity w s1 i s2 (ujęcie)
const fan = withInsertions(
  buildPattern('ch', 'ch', 'ch', 'sc', 'sc', 'sc'),
  ['s3', 's1'], ['s4', 's1'], ['s5', 's1'], ['s5', 's2'],
);

describe('previousOf', () => {
  it('zwraca poprzednie oczko', () => {
    const p = buildPattern('ch', 'ch', 'ch');
    expect(previousOf(p, 's2')).toBe('s1');
    expect(previousOf(p, 's1')).toBe('s0');
  });

  it('pierwsze oczko nie ma poprzedniego', () => {
    expect(previousOf(buildPattern('ch', 'ch'), 's0')).toBeNull();
  });

  it('nieistniejące oczko: null', () => {
    expect(previousOf(buildPattern('ch'), 'x')).toBeNull();
  });

  it('krawędzie wbicia nie są brane pod uwagę', () => {
    // s3 ma wbicie w s1, ale poprzednim oczkiem jest s2
    expect(previousOf(fan, 's3')).toBe('s2');
  });
});

describe('nextOf', () => {
  it('zwraca następne oczko', () => {
    const p = buildPattern('ch', 'ch', 'ch');
    expect(nextOf(p, 's0')).toBe('s1');
    expect(nextOf(p, 's1')).toBe('s2');
  });

  it('ostatnie oczko nie ma następnego', () => {
    expect(nextOf(buildPattern('ch', 'ch'), 's1')).toBeNull();
  });

  it('nieistniejące oczko: null', () => {
    expect(nextOf(buildPattern('ch'), 'x')).toBeNull();
  });

  it('jest odwrotnością previousOf', () => {
    const p = buildPattern('ch', 'ch', 'sc', 'sc');
    for (const id of ['s1', 's2', 's3']) {
      expect(nextOf(p, previousOf(p, id)!)).toBe(id);
    }
  });

  it('oczka wbite w dane oczko nie są „następnymi”', () => {
    // w s1 wbite są s3, s4, s5, ale następnym jest s2
    expect(nextOf(fan, 's1')).toBe('s2');
  });
});

describe('parentsOf', () => {
  it('łańcuszek bez wbicia nie ma rodziców', () => {
    expect(parentsOf(fan, 's0')).toEqual([]);
  });

  it('jeden rodzic', () => {
    expect(parentsOf(fan, 's3')).toEqual(['s1']);
  });

  it('kilku rodziców (ujęcie) w kolejności krawędzi', () => {
    expect(parentsOf(fan, 's5')).toEqual(['s1', 's2']);
  });

  it('krawędzie previous nie są rodzicami', () => {
    expect(parentsOf(buildPattern('ch', 'ch'), 's1')).toEqual([]);
  });

  it('wbicie w magiczne kółko', () => {
    const p = withInsertions(buildPattern('mr', 'sc'), ['s1', 's0']);
    expect(parentsOf(p, 's1')).toEqual(['s0']);
  });

  it('nieistniejące oczko: pusta lista', () => {
    expect(parentsOf(fan, 'x')).toEqual([]);
  });
});

describe('siblingsOf', () => {
  it('oczka wbite w ten sam punkt, bez samego oczka', () => {
    expect(siblingsOf(fan, 's3').sort()).toEqual(['s4', 's5']);
  });

  it('bez podanego rodzica: pierwszy rodzic oczka', () => {
    // s5 ma rodziców s1 i s2 - rodzeństwo liczone względem s1
    expect(siblingsOf(fan, 's5').sort()).toEqual(['s3', 's4']);
  });

  it('z podanym rodzicem: rodzeństwo względem niego', () => {
    // względem s2 oczko s5 nie ma rodzeństwa
    expect(siblingsOf(fan, 's5', 's2')).toEqual([]);
  });

  it('oczko bez rodzica nie ma rodzeństwa', () => {
    expect(siblingsOf(fan, 's0')).toEqual([]);
  });

  it('jedyne dziecko nie ma rodzeństwa', () => {
    const p = withInsertions(buildPattern('ch', 'sc'), ['s1', 's0']);
    expect(siblingsOf(p, 's1')).toEqual([]);
  });

  it('nieistniejące oczko: pusta lista', () => {
    expect(siblingsOf(fan, 'x')).toEqual([]);
  });
});

describe('firstStitch', () => {
  it('pusty wzór: null', () => {
    expect(firstStitch(buildPattern())).toBeNull();
  });

  it('oczko o najmniejszym numerze w kolejności', () => {
    expect(firstStitch(buildPattern('mr', 'sc', 'sc'))?.id).toBe('s0');
  });

  it('nie zależy od kolejności kluczy w obiekcie stitches', () => {
    const p = buildPattern('ch', 'ch', 'ch');
    const reversed = Object.fromEntries(Object.entries(p.stitches).reverse());
    expect(firstStitch({ ...p, stitches: reversed })?.id).toBe('s0');
  });

  it('po usunięciu pierwszego oczka z obiektu: następne w kolejności', () => {
    const p = buildPattern('ch', 'ch', 'ch');
    const rest = Object.fromEntries(Object.entries(p.stitches).filter(([id]) => id !== 's0'));
    expect(firstStitch({ ...p, stitches: rest })?.id).toBe('s1');
  });
});

describe('zapytania nie modyfikują wzoru', () => {
  it('wszystkie funkcje', () => {
    const before = structuredClone(fan);
    previousOf(fan, 's3'); nextOf(fan, 's1'); parentsOf(fan, 's5');
    siblingsOf(fan, 's3'); siblingsOf(fan, 's5', 's2'); firstStitch(fan);
    expect(fan).toEqual(before);
  });
});