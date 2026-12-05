import { describe, expect, it } from 'vitest';
import {
  type Vec, add, angleBetween, average, clamp, dot, normalize, rotationFromDirection,
  rotationFromUp, scale, sub, tangentFromRotation, upFromRotation, vecLength,
} from './vec';

/** Porównanie wektorów z tolerancją (domyślnie 1e-9). */
function expectVec(actual: Vec | null, expected: Vec, digits = 9) {
  expect(actual).not.toBeNull();
  expect(actual!.x).toBeCloseTo(expected.x, digits);
  expect(actual!.y).toBeCloseTo(expected.y, digits);
}

const ANGLES = [0, Math.PI / 6, Math.PI / 2, (3 * Math.PI) / 4, Math.PI - 0.01, -Math.PI / 3, -Math.PI / 2];

describe('działania podstawowe', () => {
  it('add', () => expect(add({ x: 1, y: 2 }, { x: 3, y: -5 })).toEqual({ x: 4, y: -3 }));
  it('sub', () => expect(sub({ x: 1, y: 2 }, { x: 3, y: -5 })).toEqual({ x: -2, y: 7 }));
  it('scale', () => expect(scale({ x: 1, y: -2 }, 3)).toEqual({ x: 3, y: -6 }));
  it('dot', () => expect(dot({ x: 1, y: 2 }, { x: 3, y: 4 })).toBe(11));
  it('dot wektorów prostopadłych = 0', () => expect(dot({ x: 2, y: 0 }, { x: 0, y: 5 })).toBe(0));

  it('nie modyfikują argumentów', () => {
    const a = { x: 1, y: 2 };
    const b = { x: 3, y: 4 };
    add(a, b); sub(a, b); scale(a, 2); dot(a, b);
    expect(a).toEqual({ x: 1, y: 2 });
    expect(b).toEqual({ x: 3, y: 4 });
  });
});

describe('vecLength i normalize', () => {
  it('długość trójkąta 3-4-5', () => expect(vecLength({ x: 3, y: -4 })).toBe(5));
  it('długość wektora zerowego', () => expect(vecLength({ x: 0, y: 0 })).toBe(0));

  it('normalize daje wektor jednostkowy o tym samym kierunku', () => {
    expectVec(normalize({ x: 3, y: -4 }), { x: 0.6, y: -0.8 });
  });

  it('normalize wektora jednostkowego go nie zmienia', () => {
    expectVec(normalize({ x: 0, y: 1 }), { x: 0, y: 1 });
  });

  it('normalize wektora zerowego zwraca null', () => {
    expect(normalize({ x: 0, y: 0 })).toBeNull();
  });

  it('normalize wektora krótszego niż próg zwraca null', () => {
    expect(normalize({ x: 1e-10, y: 0 })).toBeNull();
  });
});

describe('konwencja obrotu (SVG: oś y w dół, obrót 0 = symbol pionowo)', () => {
  it('obrót 0: góra wskazuje w górę ekranu, styczna w prawo', () => {
    expectVec(upFromRotation(0), { x: 0, y: -1 });
    expectVec(tangentFromRotation(0), { x: 1, y: 0 });
  });

  it('obrót pi/2 (zgodnie z ruchem wskazówek zegara): góra wskazuje w prawo', () => {
    expectVec(upFromRotation(Math.PI / 2), { x: 1, y: 0 });
    expectVec(tangentFromRotation(Math.PI / 2), { x: 0, y: 1 });
  });

  it.each(ANGLES)('dla kąta %f: góra i styczna są jednostkowe i prostopadłe', (theta) => {
    const up = upFromRotation(theta);
    const t = tangentFromRotation(theta);
    expect(vecLength(up)).toBeCloseTo(1, 12);
    expect(vecLength(t)).toBeCloseTo(1, 12);
    expect(dot(up, t)).toBeCloseTo(0, 12);
  });

  it.each(ANGLES)('rotationFromUp odwraca upFromRotation (kąt %f)', (theta) => {
    expect(rotationFromUp(upFromRotation(theta))).toBeCloseTo(theta, 12);
  });

  it.each(ANGLES)('rotationFromDirection odwraca tangentFromRotation (kąt %f)', (theta) => {
    expect(rotationFromDirection(tangentFromRotation(theta))).toBeCloseTo(theta, 12);
  });

  it('rotationFromUp nie zależy od długości wektora', () => {
    expect(rotationFromUp({ x: 5, y: -5 })).toBeCloseTo(rotationFromUp({ x: 1, y: -1 }), 12);
  });

  it('wynik w przedziale (-pi, pi]', () => {
    expect(rotationFromUp({ x: 0, y: 1 })).toBeCloseTo(Math.PI, 12);   // góra w dół ekranu
    expect(rotationFromDirection({ x: -1, y: 0 })).toBeCloseTo(Math.PI, 12);
  });
});

describe('clamp', () => {
  it('wartość w przedziale bez zmian', () => expect(clamp(0.3, 0, 1)).toBe(0.3));
  it('poniżej minimum', () => expect(clamp(-2, 0, 1)).toBe(0));
  it('powyżej maksimum', () => expect(clamp(5, 0, 1)).toBe(1));
  it('na granicach', () => {
    expect(clamp(0, 0, 1)).toBe(0);
    expect(clamp(1, 0, 1)).toBe(1);
  });
});

describe('angleBetween (dla wektorów jednostkowych)', () => {
  const right = { x: 1, y: 0 };

  it('ten sam kierunek: 0', () => expect(angleBetween(right, right)).toBe(0));
  it('prostopadłe: pi/2', () => expect(angleBetween(right, { x: 0, y: 1 })).toBeCloseTo(Math.PI / 2, 12));
  it('przeciwne: pi', () => expect(angleBetween(right, { x: -1, y: 0 })).toBeCloseTo(Math.PI, 12));
  it('symetryczny', () => {
    const a = upFromRotation(0.4);
    const b = upFromRotation(1.3);
    expect(angleBetween(a, b)).toBeCloseTo(angleBetween(b, a), 12);
    expect(angleBetween(a, b)).toBeCloseTo(0.9, 12);
  });

  it('iloczyn skalarny minimalnie > 1 (błąd zaokrągleń) nie daje NaN', () => {
    const a = { x: 1 + 1e-15, y: 0 };
    expect(angleBetween(a, a)).toBe(0);
  });
});

describe('average', () => {
  it('pusta tablica: (0, 0)', () => expect(average([])).toEqual({ x: 0, y: 0 }));
  it('jeden punkt: ten punkt', () => expect(average([{ x: 3, y: -1 }])).toEqual({ x: 3, y: -1 }));
  it('kilka punktów: środek ciężkości', () => {
    expect(average([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 2, y: 6 }])).toEqual({ x: 2, y: 2 });
  });
  it('przyjmuje obiekty z dodatkowymi polami (np. StitchPlacement)', () => {
    const pts = [{ x: 0, y: 0, rotation: 1 }, { x: 2, y: 2, rotation: 3 }];
    expect(average(pts)).toEqual({ x: 1, y: 1 });
  });
  it('nie modyfikuje tablicy', () => {
    const pts = [{ x: 1, y: 1 }, { x: 3, y: 3 }];
    average(pts);
    expect(pts).toEqual([{ x: 1, y: 1 }, { x: 3, y: 3 }]);
  });
});