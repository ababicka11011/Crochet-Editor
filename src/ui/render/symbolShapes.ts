import type { Layout } from '../../contracts/Layout';
import type { Pattern, StitchId, StitchType } from '../../model';
import { EDGE_LEN } from '../../layout/geometry/edgeGeometry';
import { type Vec, add, average, dot, normalize, scale, sub, upFromRotation, vecLength } from '../../layout/geometry/vec';

export type Shape =
  | { kind: 'line'; a: Vec; b: Vec }
  | { kind: 'dot'; c: Vec; r: number }
  | { kind: 'ring'; c: Vec; r: number }
  | { kind: 'ellipse'; c: Vec; rx: number; ry: number; angle: number };   // angle w stopniach (SVG)

export const SYMBOL_STROKE = 5;

// --- Parametry rysowania (px) -------------------------------------------
const BAR = 0.4 * EDGE_LEN;          // połowa poprzeczki
const CHAIN_RY = 0.15 * EDGE_LEN;    // połowa grubości elipsy łańcuszka
const MARK = 0.18 * EDGE_LEN;        // połowa długości kreski na nóżce
const MARK_ANGLE = Math.PI / 3;      // kąt kreski względem nóżki
const MR_RADIUS = 0.3 * EDGE_LEN;
const SLIP_RADIUS = 0.15 * EDGE_LEN;
const SLIP_OFFSET = 0.28 * EDGE_LEN; // odsunięcie kropki od krawędzi
const LEG_GAP = 0.4 * EDGE_LEN;   // odstęp końca nóżki od punktu wbicia
const SC_HALF = 0.25 * EDGE_LEN;   // połowa poprzeczki krzyżyka

/** Liczba kresek na nóżce: hdc - T bez kresek, dc - jedna, tr - dwie. */
const MARKS: Partial<Record<StitchType, number>> = { hdc: 0, dc: 1, tr: 2 };

const rotate = (v: Vec, a: number): Vec => ({
  x: v.x * Math.cos(a) - v.y * Math.sin(a),
  y: v.x * Math.sin(a) + v.y * Math.cos(a),
});
const mirror = (p: Vec, q: Vec): Vec => sub(scale(p, 2), q);   // odbicie q względem p

function buildIndex(pattern: Pattern) {
  const prev = new Map<StitchId, StitchId>();
  const next = new Map<StitchId, StitchId>();
  const parents = new Map<StitchId, StitchId[]>();
  for (const e of pattern.edges) {
    if (e.kind === 'previous') {
      prev.set(e.from, e.to);                    // krawędź od nowszego do starszego
      next.set(e.to, e.from);
    } else if (e.kind === 'insertion') {
      const list = parents.get(e.from);
      if (list) list.push(e.to); else parents.set(e.from, [e.to]);
    }
  }
  return { prev, next, parents };
}

/** Punkt w kierunku sąsiada, nie dalej niż połowa odległości do niego. */
function toward(p: Vec, q: Vec): Vec | null {
  const d = sub(q, p);
  const n = normalize(d);
  return n ? add(p, scale(n, Math.min(BAR, vecLength(d) / 2))) : null;
}

/** Poprzeczka oczka: od strony poprzedniego do strony następnego sąsiada z tej samej warstwy. */
function crossbar(p: Vec, prev: Vec | null, next: Vec | null, disp: number): [Vec, Vec] {
  let a = prev ? toward(p, prev) : null;
  let b = next ? toward(p, next) : null;
  if (a && !b) b = mirror(p, a);          // ostatnie oczko: przedłużenie krawędzi wychodzącej
  if (b && !a) a = mirror(p, b);          // pierwsze oczko warstwy: analogicznie
  if (!a || !b) {                          // oczko bez sąsiadów w warstwie: poziomo
    a = { x: p.x - disp, y: p.y };
    b = { x: p.x + disp, y: p.y };
  }
  return [a, b];
}

/** Koniec nóżki: rodzic przesunięty w stronę poprzeczki o LEG_GAP (najwyżej 30% długości). */
function legEnd(m: Vec, parent: Vec): Vec {
  const full = sub(parent, m);
  const d = normalize(full);
  return d ? sub(parent, scale(d, Math.min(LEG_GAP, vecLength(full) * 0.3))) : parent;
}

/** Nóżka od środka poprzeczki do rodzica, z kreskami oznaczającymi wysokość. */
function leg(m: Vec, parent: Vec, marks: number, out: Shape[]) {
  const full = sub(parent, m);
  const d = normalize(full);
  if (!d) return;

  const end = legEnd(m, parent);
  out.push({ kind: 'line', a: m, b: end });

  if (marks === 0) return;
  const k = scale(rotate(d, MARK_ANGLE), MARK);
  for (let i = 1; i <= marks; i++) {
    const q = add(m, scale(sub(end, m), i / (marks + 1)));
    out.push({ kind: 'line', a: sub(q, k), b: add(q, k) });
  }
}

/**
 * Zamienia wzór z układem na kształty symboli szydełkowych.
 * Symbole budowane są z pozycji sąsiadów i rodziców (nie z rotation/sw/sh),
 * więc zawsze łączą się z sąsiednimi oczkami.
 */
export function symbolShapes(pattern: Pattern, layout: Layout): Shape[] {
  const idx = buildIndex(pattern);
  const pos = (id: StitchId | undefined): Vec | null => {
    const pl = id === undefined ? undefined : layout.placements[id];
    return pl ? { x: pl.x, y: pl.y } : null;
  };
//   const sameLayerPos = (id: StitchId | undefined, layer: number): Vec | null =>
//     id !== undefined && pattern.stitches[id]?.layer === layer ? pos(id) : null;

  const out: Shape[] = [];

  for (const s of Object.values(pattern.stitches)) {
    const p = pos(s.id);
    if (!p) continue;

    if (s.type === 'mr') { out.push({ kind: 'ring', c: p, r: MR_RADIUS }); continue; }
    if (s.type === 'hole') continue;

    // const [a, b] = crossbar(
    //   p,
    //   sameLayerPos(idx.prev.get(s.id), s.layer),
    //   sameLayerPos(idx.next.get(s.id), s.layer),
    //   BAR
    // );

    const [a, b] = crossbar(
      p,
      pos(idx.prev.get(s.id)),
      pos(idx.next.get(s.id)),
      BAR
    );

    if (s.type === 'ch') {
      const d = sub(b, a);
      const along = normalize(d);

      // prostopadła do łańcucha, skierowana w stronę "góry" łańcuszka (ku oczkom w niego wbitym)
      let up: Vec = along ? { x: -along.y, y: along.x } : { x: 0, y: -1 };
      const pl = layout.placements[s.id]!;
      if (dot(up, upFromRotation(pl.rotation)) < 0) up = scale(up, -1);

      // elipsa wisi pod osią: jej górna krawędź dotyka punktu oczka
      const c = sub(p, scale(up, CHAIN_RY));
      out.push({
        kind: 'ellipse', c, rx: vecLength(d) / 2, ry: CHAIN_RY,
        angle: (Math.atan2(d.y, d.x) * 180) / Math.PI,
      });
      continue;
    }

    const m = scale(add(a, b), 0.5);
    const parents = (idx.parents.get(s.id) ?? [])
      .map((id) => pos(id))
      .filter((q): q is Vec => q !== null);

    if (s.type === 'sc' && parents.length > 0) {
    // półsłupek: "+" na każdej nóżce, bez wspólnej poprzeczki
      for (const parent of parents) {
        const end = legEnd(p, parent);
        out.push({ kind: 'line', a: p, b: end });

        const d = normalize(sub(end, p));
        if (!d) continue;
        const mid = scale(add(p, end), 0.5);
        const perp = scale({ x: -d.y, y: d.x }, SC_HALF);
        out.push({ kind: 'line', a: sub(mid, perp), b: add(mid, perp) });
      }
    } else {
      out.push({ kind: 'line', a, b });
      for (const parent of parents) leg(m, parent, MARKS[s.type] ?? 0, out);
    }
  }

  // oczka ścisłe: kropka nad środkiem krawędzi, po zewnętrznej stronie wzoru
  const all = Object.values(layout.placements).map((q) => ({ x: q.x, y: q.y }));
  const mr = Object.values(pattern.stitches).find((s) => s.type === 'mr');
  const center = (mr && pos(mr.id)) ?? (all.length ? average(all) : { x: 0, y: 0 });

  for (const e of pattern.edges) {
    if (e.kind !== 'slip-stitch') continue;
    const pa = pos(e.from), pb = pos(e.to);
    if (!pa || !pb) continue;
    const mid = scale(add(pa, pb), 0.5);
    const along = normalize(sub(pb, pa));
    let n: Vec = along ? { x: -along.y, y: along.x } : { x: 0, y: -1 };
    if ((mid.x - center.x) * n.x + (mid.y - center.y) * n.y < 0) n = scale(n, -1);
    out.push({ kind: 'dot', c: add(mid, scale(n, SLIP_OFFSET)), r: SLIP_RADIUS });
  }

  return out;
}

/*
Testy, które warto dodać
ostatnie oczko: poprzeczka symetryczna względem P (przedłużenie),
pierwsze oczko nowej warstwy: poprzeczka nie idzie w stronę oczka z poprzedniej warstwy,
słupek: jedna nóżka do rodzica i jedna kreska w jej połowie,
ujęcie (dwóch rodziców): dwie nóżki ze wspólnego punktu M,
łańcuszek: elipsa z osią wielką wzdłuż kierunku sąsiadów,
oczko ścisłe: kropka po stronie przeciwnej do środka wzoru.
*/