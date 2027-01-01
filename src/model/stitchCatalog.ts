import type { EdgeKind, StitchType } from '../model';

export interface StitchGeometry {
  type: StitchType;
  baseWidth: number;      // szerokość symbolu w jednostkach modelu
  baseHeight: number;     // wysokość symbolu w jednostkach modelu
  minRatio?: number;  // minimalne proporcje H/W symbolu
  maxRatio?: number;  // minimalne proporcje H/W symbolu
}

export const DEFAULT_GEOMETRY: Record<StitchType, StitchGeometry | undefined> = {
  ch: { type: 'ch', baseWidth: 1, baseHeight: 0.0 },
  sc: { type: 'sc', baseWidth: 1, baseHeight: 1, minRatio: 0.8, maxRatio: 1.2 },
  hdc: { type: 'hdc', baseWidth: 1, baseHeight: 1.5, minRatio: 1.2, maxRatio: 1.8 },
  dc: { type: 'dc', baseWidth: 1, baseHeight: 2, minRatio: 1.6, maxRatio: 2.4 },
  tr: { type: 'tr', baseWidth: 1, baseHeight: 3, minRatio: 2.5, maxRatio: 3.5 },
  mr: undefined,    // magiczne kółka nie mają określonej geometrii
  hole: undefined,  // otwory nie mają określonej geometrii
};

/**
 * Aktualna geometria: domyślna + zmiany użytkownika. Moduły layout/ i metrics czytają ją w chwili
 * wywołania, więc wystarczy zmienić wartości w miejscu (applyGeometry). Jednostką bazową jest
 * szerokość łańcuszka (= 1), dlatego ch, mr i hole nie podlegają zmianom.
 */
export const STITCH_GEOMETRY: Record<StitchType, StitchGeometry | undefined> = structuredClone(DEFAULT_GEOMETRY);

export type EditableStitch = 'sc' | 'hdc' | 'dc' | 'tr';
export const EDITABLE_STITCHES: readonly EditableStitch[] = ['sc', 'hdc', 'dc', 'tr'];
export type GeometryOverrides = Partial<Record<EditableStitch, { width: number; height: number }>>;
export const GEOMETRY_LIMITS = { min: 0.2, max: 8 } as const;


let currentOverrides: GeometryOverrides = {};

/** Ostatnio zastosowane zmiany (wysyłane do workera razem z żądaniem układu). */
export const getGeometryOverrides = (): GeometryOverrides => currentOverrides;

/** Odrzuca wszystko, co nie jest poprawną parą (szerokość, wysokość) w dozwolonym zakresie. */
export function sanitizeGeometry(raw: unknown): GeometryOverrides {
  const out: GeometryOverrides = {};
  if (typeof raw !== 'object' || raw === null) return out;
  const src = raw as Record<string, { width?: unknown; height?: unknown } | null | undefined>;
  const ok = (n: unknown): n is number =>
    typeof n === 'number' && Number.isFinite(n) && n >= GEOMETRY_LIMITS.min && n <= GEOMETRY_LIMITS.max;
  for (const t of EDITABLE_STITCHES) {
    const w = src[t]?.width;
    const h = src[t]?.height;
    if (ok(w) && ok(h)) out[t] = { width: w, height: h };
  }
  return out;
}

/** Ustawia geometrię na domyślną + podane zmiany. Proporcje graniczne H/W skalują się z proporcją oczka. */
export function applyGeometry(overrides: GeometryOverrides): void {
  currentOverrides = overrides;
  for (const t of EDITABLE_STITCHES) {
    const def = DEFAULT_GEOMETRY[t]!;
    const o = overrides[t];
    const width = o?.width ?? def.baseWidth;
    const height = o?.height ?? def.baseHeight;
    const k = height / width / (def.baseHeight / def.baseWidth);
    STITCH_GEOMETRY[t] = {
      ...def,
      baseWidth: width,
      baseHeight: height,
      minRatio: (def.minRatio ?? 0) * k,
      maxRatio: (def.maxRatio ?? 0) * k,
    };
  }
}

export interface StitchInfo {
  label: string;
  /** Czy to oczko może być wbite w inne punkty (ma krawędzie insertion). */
  canInsert: boolean;
}

export interface StitchInfo {
  label: string;
  /** Skrót wyświetlany w kółku wierzchołka. */
  short: string;
  /** Czy to oczko może być wbite w inne punkty (ma krawędzie insertion). */
  canInsert: boolean;
}

export const CATALOG: Record<StitchType, StitchInfo> = {
  ch: { label: 'Łańcuszek', short: 'ch', canInsert: false },
  sc: { label: 'Półsłupek', short: 'sc', canInsert: true },
  hdc: { label: 'Słupek półpodwójny', short: 'hdc', canInsert: true },
  dc: { label: 'Słupek', short: 'dc', canInsert: true },
  tr: { label: 'Słupek podwójny', short: 'tr', canInsert: true },
  mr: { label: 'Magiczne kółko', short: 'mr', canInsert: false },
  hole: { label: 'Otwór', short: 'h', canInsert: false },
};

export const PALETTE_TYPES: StitchType[] = ['ch', 'sc', 'hdc', 'dc', 'tr', 'mr'];

export const LAYER_COLORS = ['#3b4fb8', '#c0392b', '#1f8a5b', '#b7791f', '#8e44ad', '#16808f'];
export const layerColor = (layer: number) =>
  LAYER_COLORS[(Math.max(1, layer) - 1) % LAYER_COLORS.length] ?? '#3b4fb8';

export const EDGE_LABEL: Partial<Record<EdgeKind, string>> = {
  previous: 'previous',
  insertion: 'insert',
  'slip-stitch': 'slip stitch',
};

