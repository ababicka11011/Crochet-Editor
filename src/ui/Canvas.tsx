import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as RPointerEvent } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import {
  addEdgeAtom, addVertexAtom, addVertexIntoAtom, endMoveAtom, layoutAtom, moveNodeAtom, patternAtom, showDeformationsAtom, 
  toolAtom, createSpaceAtom, drawSymbolsAtom
} from '../controller/store';
import { edgeOffsets, edgePath, NODE_RADIUS } from '../layout/geometry/edgeGeometry';
import { CATALOG, layerColor } from '../model/stitchCatalog';
import { deformationOf, overlapByStitch, toModel } from '../layout/metrics';
import { SYMBOL_STROKE, symbolShapes } from './render/symbolShapes';
import type { EdgeKind } from '../model';


const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const MARKERS: EdgeKind[] = ['previous', 'insertion', 'slip-stitch', 'surrounding'] as const;
const STROKE: Record<EdgeKind, string> = { previous: 'stroke-neutral-500', insertion: 'stroke-black', 'slip-stitch': 'stroke-black', surrounding: 'stroke-neutral-500' };
const FILL: Record<EdgeKind, string> = { previous: 'fill-neutral-500', insertion: 'fill-black', 'slip-stitch': 'fill-black', surrounding: 'fill-neutral-500' };
const DASH: Partial<Record<EdgeKind, string>> = { 'slip-stitch': '5 3', surrounding: '2 3' };

export function Canvas() {
  const pattern = useAtomValue(patternAtom);
  const layout = useAtomValue(layoutAtom);
  const tool = useAtomValue(toolAtom);
  const showDeformations = useAtomValue(showDeformationsAtom);
  const drawSymbols = useAtomValue(drawSymbolsAtom);
  const addVertex = useSetAtom(addVertexAtom);
  const addVertexInto = useSetAtom(addVertexIntoAtom);
  const addEdge = useSetAtom(addEdgeAtom);
  const move = useSetAtom(moveNodeAtom);
  const endMove = useSetAtom(endMoveAtom);
  const createSpace = useSetAtom(createSpaceAtom);

  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState({ x: 400, y: 300, zoom: 1 });
  const [pending, setPending] = useState<string | null>(null); // początek krawędzi
  const [mouse, setMouse] = useState<{ x: number; y: number } | null>(null);
  const pan = useRef<{ sx: number; sy: number; lx: number; ly: number; moved: boolean } | null>(null);
  const dragNode = useRef<{ id: string; sx: number; sy: number; moved: boolean } | null>(null);

  // Zmiana trybu anuluje zaczętą krawędź 
  const [prevTool, setPrevTool] = useState(tool);
  if (prevTool !== tool) {
    setPrevTool(tool);
    setPending(null);
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPending(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const offsets = useMemo(() => edgeOffsets(pattern.edges), [pattern.edges]);

  const edgeKeys = useMemo(() => {
    const seen = new Map<string, number>();
    return pattern.edges.map((e) => {
      const base = `${e.kind}-${e.from}-${e.to}`;
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      return n === 0 ? base : `${base}-${n}`;
    });
  }, [pattern.edges]);

  const overlaps = useMemo(
    () => (showDeformations ? overlapByStitch(pattern, toModel(layout)) : null),
    [showDeformations, pattern, layout],
  );

  const shapes = useMemo(() => {
    if (drawSymbols)
      return symbolShapes(pattern, layout);
    else
      return [];
  }, [drawSymbols, pattern, layout]);

  const toWorld = (cx: number, cy: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: (cx - r.left - view.x) / view.zoom, y: (cy - r.top - view.y) / view.zoom };
  };

  const zoomAt = (f: number, px: number, py: number) =>
    setView((v) => {
      const z = clamp(v.zoom * f, 0.2, 5);
      const k = z / v.zoom;
      return { zoom: z, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
    });

  const centre = () => {
    const r = svgRef.current!.getBoundingClientRect();
    return [r.width / 2, r.height / 2] as const;
  };

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const w = toWorld(e.clientX, e.clientY);
    if (pending) setMouse(w);
    const d = dragNode.current;
    if (d) {
      if (e.buttons === 0) { dragNode.current = null; endMove(); return; }
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
      d.moved = true;
      move({ id: d.id, x: w.x, y: w.y });
      return;
    }
    const p = pan.current;
    if (p && e.buttons !== 0) {
      if (!p.moved && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 4) return;
      p.moved = true;
      const dx = e.clientX - p.lx;
      const dy = e.clientY - p.ly;
      p.lx = e.clientX;
      p.ly = e.clientY;
      setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
    }
  };

  const onUp = (e: RPointerEvent<SVGSVGElement>) => {
    if (dragNode.current) { dragNode.current = null; endMove(); }
    const p = pan.current;
    pan.current = null;
    if (p && !p.moved) {
      if (tool === 'vertex') {
        const w = toWorld(e.clientX, e.clientY);
        addVertex({ x: w.x, y: w.y });
      } else {
        setPending(null);
      }
    }
  };

  const onLeave = () => {
    if (dragNode.current) { dragNode.current = null; endMove(); }
    pan.current = null;
  };

  const pendingPos = pending ? layout.placements[pending] : undefined;

  return (
    <div className="absolute inset-0">
      <svg
        ref={svgRef}
        className={`h-full w-full touch-none bg-white select-none ${
          tool === 'vertex' ? 'cursor-crosshair' : 'cursor-default'
        }`}
        onWheel={(e) => {
          const r = svgRef.current!.getBoundingClientRect();
          zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top);
        }}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={onLeave}
      >
        <defs>
          {MARKERS.map((k) => (
            <marker key={k} id={`arr-${k}`} viewBox="0 0 10 10" refX="9" refY="5"
              markerWidth="7" markerHeight="7" orient="auto">
              <path className={FILL[k]} d="M0 0L10 5L0 10z" />
            </marker>
          ))}
        </defs>
        <rect
          width="100%" height="100%" fill="transparent"
          onPointerDown={(e) => { pan.current = { sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false }; }}
        />
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          {/* Rysowanie krawędzi łączących oczka */}
          {!drawSymbols && pattern.edges.map((e, i) => {
            const a = layout.placements[e.from];
            const b = layout.placements[e.to];
            if (!a || !b) return null;
            const g = edgePath(a, b, offsets[i] ?? 0);
            if (!g) return null;
            return (
              <g key={edgeKeys[i]}>
                <path
                  d={g.d}
                  strokeWidth={1.5}
                  strokeDasharray={DASH[e.kind]}
                  className={`fill-none ${STROKE[e.kind]}`}
                  markerEnd={`url(#arr-${e.kind})`}
                />
                {e.kind === 'slip-stitch' && (
                  <text
                    x={g.lx} y={g.ly - 3} textAnchor="middle" strokeWidth={3}
                    className="fill-black stroke-white text-[8px] [paint-order:stroke]"
                  >
                    sl st
                  </text>
                )}
              </g>
            );
          })}

          {/* Rysowanie symboli (jeśli włączone) */} 
          {drawSymbols && (
            <g className="pointer-events-none">
              {shapes.map((sh, i) => {
                switch (sh.kind) {
                  case 'line':
                    return <line key={i} x1={sh.a.x} y1={sh.a.y} x2={sh.b.x} y2={sh.b.y}
                      strokeWidth={SYMBOL_STROKE} strokeLinecap="round" className="stroke-black" />;
                  case 'dot':
                    return <circle key={i} cx={sh.c.x} cy={sh.c.y} r={sh.r} className="fill-black" />;
                  case 'ring':
                    return <circle key={i} cx={sh.c.x} cy={sh.c.y} r={sh.r} strokeWidth={SYMBOL_STROKE} className="fill-none stroke-black" />;
                  case 'ellipse':
                    return <ellipse key={i} cx={0} cy={0} rx={sh.rx} ry={sh.ry} strokeWidth={SYMBOL_STROKE}
                      transform={`translate(${sh.c.x} ${sh.c.y}) rotate(${sh.angle})`} className="fill-none stroke-black" />;
                }
              })}
            </g>
          )}

          {/* Linia wyznaczająca tworzoną krawędź */}
          {pendingPos && mouse && (
            <line
              x1={pendingPos.x} y1={pendingPos.y} x2={mouse.x} y2={mouse.y}
              strokeWidth={1.2} strokeDasharray="3 3"
              className="pointer-events-none stroke-neutral-500"
            />
          )}

          {/* Rysowanie węzłów/niewidocznych nakładek wyłapujących kliknięcia */}
          {Object.values(pattern.stitches).map((s) => {
            const pl = layout.placements[s.id];
            if (!pl) return null;
            const d = showDeformations ? deformationOf(s.type, pl, overlaps?.get(s.id)) : null;

            return (
              <g
                key={s.id}
                className="group cursor-pointer"
                transform={`translate(${pl.x} ${pl.y})`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (tool === 'vertex') {
                    dragNode.current = { id: s.id, sx: e.clientX, sy: e.clientY, moved: false };
                  } else if (!pending) {
                    setPending(s.id);
                  }
                }}
                onPointerUp={() => {
                  if (tool !== 'vertex' && pending && pending !== s.id) {
                    if (tool === 'surrounding') createSpace({ from: pending, to: s.id });
                    else addEdge({ from: pending, to: s.id });
                    setPending(null);
                    setMouse(null);
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setPending(null);
                  if (tool === 'surrounding') createSpace({ from: s.id, to: s.id });
                  else addVertexInto(s.id);
                }}
              >
                <title>{`${s.type} #${s.order + 1}, warstwa ${s.layer}${
                  d && d.reasons.length ? ' · ' + d.reasons.join('; ') : ''
                }`}</title>
                {!drawSymbols && pattern.cursor === s.id && (
                  <circle r={NODE_RADIUS + 5} strokeWidth={2} className="fill-none stroke-black" />
                )}
                {pending === s.id && (
                  <circle r={NODE_RADIUS + 5} strokeWidth={1.5} strokeDasharray="3 2" className="fill-none stroke-black" />
                )}
                {d && d.level !== 'none' && (
                  <circle
                    r={NODE_RADIUS + 4}
                    strokeWidth={2}
                    strokeDasharray={d.level === 'mild' ? '4 3' : undefined}
                    className={`pointer-events-none fill-none ${d.level === 'strong' ? 'stroke-red-600' : 'stroke-amber-500'}`}
                  />
                )}
                {drawSymbols ? (
                  // obszar kliknięcia: niewidoczny, delikatnie podświetlany po najechaniu
                  <circle
                    r={NODE_RADIUS}
                    className="fill-transparent group-hover:fill-neutral-300/40"
                  />
                ) : s.type === 'hole' ? (
                  <circle r={NODE_RADIUS * 0.6} strokeWidth={1.5} strokeDasharray="3 2"
                    className="fill-white stroke-neutral-500 group-hover:fill-neutral-200" />
                ) : (
                  <>
                    <circle
                      r={NODE_RADIUS} strokeWidth={2} stroke={layerColor(s.layer)}
                      className="fill-white group-hover:fill-neutral-200"
                    />
                    <text
                      textAnchor="middle" dominantBaseline="central"
                      className="pointer-events-none fill-black text-[10px] font-semibold"
                    >
                      {CATALOG[s.type].short}
                    </text>
                  </>
                )}
              
              </g>
            );
          })}

        </g>
      </svg>
      <div className="absolute right-3 bottom-3 flex items-center gap-2 rounded-sm border border-neutral-400 bg-white px-1.5 py-0.5">
        <button type="button" aria-label="Oddal" className="cursor-pointer px-2" onClick={() => zoomAt(1 / 1.25, ...centre())}>−</button>
        <span>{Math.round(view.zoom * 100)}%</span>
        <button type="button" aria-label="Przybliż" className="cursor-pointer px-2" onClick={() => zoomAt(1.25, ...centre())}>+</button>
      </div>
    </div>
  );
}