export type Vec = { x: number; y: number };

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;

export const upFromRotation = (theta: number): Vec => ({ x: Math.sin(theta), y: -Math.cos(theta) });
export const tangentFromRotation = (theta: number): Vec => ({ x: Math.cos(theta), y: Math.sin(theta) });
export const rotationFromUp = (v: Vec): number => Math.atan2(v.x, -v.y);
export const rotationFromDirection = (v: Vec): number => Math.atan2(v.y, v.x);

export const vecLength = (v: Vec): number => Math.hypot(v.x, v.y);

export const normalize = (v: Vec): Vec | null => {
  const len = vecLength(v);
  return len < 1e-9 ? null : { x: v.x / len, y: v.y / len };
};

export const clamp = (v: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, v));

export const angleBetween = (a: Vec, b: Vec): number =>
  Math.acos(clamp(dot(a, b), -1, 1));

/** Średnia pozycja punktów (środek ciężkości). Dla pustej tablicy zwraca (0, 0). */
export function average(points: readonly Vec[]): Vec {
  if (points.length === 0) return { x: 0, y: 0 };
  let x = 0, y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return { x: x / points.length, y: y / points.length };
}