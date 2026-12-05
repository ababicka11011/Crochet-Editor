import { useAtom, useSetAtom, useAtomValue } from 'jotai';
import { patternAtom, selectedTypeAtom, showDeformationsAtom, toolAtom, engineListAtom, engineIdAtom, selectEngineAtom } from '../controller/store';
import type { Tool } from '../controller/store';
import { CATALOG, PALETTE_TYPES } from '../model/stitchCatalog';
import { Button } from './Button';

const TOOLS: { id: Tool; label: string; key: string; hint: string }[] = [
  { id: 'vertex', label: 'Wierzchołki', key: 'v', hint: 'Kliknij puste miejsce, aby dodać wierzchołek (z krawędzią previous do bieżącego). Przeciągnij wierzchołek, aby go przesunąć.' },
  { id: 'insertion', label: 'Krawędź: insert', key: 'i', hint: 'Przeciągnij od oczka do punktu, w który jest wbite (albo kliknij oba po kolei). Bieżący wierzchołek się nie zmienia.' },
  { id: 'slip-stitch', label: 'Krawędź: slip stitch', key: 'l', hint: 'Zacznij od bieżącego wierzchołka (pierścień) i wskaż cel. Cel staje się bieżącym wierzchołkiem.' },
  { id: 'surrounding', label: 'Otwór', key: 'o', hint: 'Kliknij pierwszy i ostatni łańcuszek łuku, aby utworzyć pod nim otwór. Potem wbijaj oczka w otwór tak jak w zwykłe oczko.' },
];

const h2 = 'mb-1.5 mt-4 text-[13px] font-bold first:mt-0';

export function Palette() {
  const [tool, setTool] = useAtom(toolAtom);
  const [type, setType] = useAtom(selectedTypeAtom);
  const [showDeformations, setShowDeformations] = useAtom(showDeformationsAtom);
  const pattern = useAtomValue(patternAtom);
  const cursor = pattern.cursor ? pattern.stitches[pattern.cursor] : undefined;
  const hint = TOOLS.find((t) => t.id === tool)?.hint;
  const engines = useAtomValue(engineListAtom);
  const engineId = useAtomValue(engineIdAtom);
  const selectEngine = useSetAtom(selectEngineAtom);

  return (
    <aside className="overflow-auto border-r border-neutral-300 bg-white p-3">
      <h2 className={h2}>Tryb</h2>
      <div className="grid gap-1">
        {TOOLS.map((t) => (
          <Button 
            key={t.id} 
            active={t.id === tool} 
            aria-keyshortcuts={t.key} 
            className="flex w-full items-center gap-2 text-left" 
            onClick={() => setTool(t.id)}
          >
            {t.label}
            <kbd className="ml-auto inline-grid size-5 flex-none place-items-center rounded-sm border border-neutral-400 bg-white font-mono text-[11px] leading-none text-neutral-600">
              {t.key}
            </kbd>
          </Button>
        ))}
      </div>
      <p className="mt-2 text-[12.5px] text-neutral-600">{hint}</p>

      <h2 className={h2}>Typ wierzchołka</h2>
      <ul className={`m-0 grid list-none grid-cols-1 gap-1 p-0 ${tool === 'vertex' ? '' : 'opacity-50'}`}>
        {PALETTE_TYPES.map((t) => (
          <li key={t}>
            <Button
              active={t === type}
              aria-keyshortcuts={(PALETTE_TYPES.indexOf(t) + 1).toString()}
              pad="px-1.5 py-1"
              className="flex w-full items-center gap-2 text-left text-[12.5px]"
              onClick={() => { setType(t); setTool('vertex'); }}
            >
              <span className="inline-grid size-[26px] flex-none place-items-center rounded-full border-[1.5px] border-black bg-white text-[10px] font-semibold">
                {t}
              </span>
              <span>{CATALOG[t].label}</span>
              <kbd className="ml-auto inline-grid size-5 flex-none place-items-center rounded-sm border border-neutral-400 bg-white font-mono text-[11px] leading-none text-neutral-600">
                {PALETTE_TYPES.indexOf(t) + 1}
              </kbd>
            </Button>
          </li>
        ))}
      </ul>

      <h2 className={h2}>Krawędzie</h2>
      <ul className="m-0 grid list-none gap-1 p-0 text-[12.5px]">
        <li className="flex items-center gap-2">
          <svg width="34" height="8"><line x1="0" y1="4" x2="34" y2="4" strokeWidth={1.5} className="stroke-neutral-500" /></svg>
          previous
        </li>
        <li className="flex items-center gap-2">
          <svg width="34" height="8"><line x1="0" y1="4" x2="34" y2="4" strokeWidth={1.5} className="stroke-black" /></svg>
          insert
        </li>
        <li className="flex items-center gap-2">
          <svg width="34" height="8"><line x1="0" y1="4" x2="34" y2="4" strokeWidth={1.5} strokeDasharray="5 3" className="stroke-black" /></svg>
          slip stitch
        </li>
        <li className="flex items-center gap-2">
          {/* <svg width="34" height="8"><line x1="0" y1="4" x2="34" y2="4" strokeWidth={1.5} strokeDasharray="5 3" className="stroke-neutral-500" /></svg> */}
          <svg width="34" height="8"><line x1="0" y1="4" x2="34" y2="4" strokeWidth={1.5} strokeDasharray="2 3" className="stroke-neutral-500" /></svg>
          surrounding
        </li>
      </ul>

      <dl className="mt-4 mb-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        <dt className="text-neutral-600">Bieżący</dt>
        <dd className="m-0 text-right">{cursor ? `${cursor.type} #${cursor.order + 1}` : '-'}</dd>
        <dt className="text-neutral-600">Warstwa</dt>
        <dd className="m-0 text-right">{pattern.currentLayer}</dd>
        <dt className="text-neutral-600">Wierzchołków</dt>
        <dd className="m-0 text-right">{Object.keys(pattern.stitches).length}</dd>
        <dt className="text-neutral-600">Krawędzi</dt>
        <dd className="m-0 text-right">{pattern.edges.length}</dd>
      </dl>

      <div className="relative">
        <select
          aria-label="Silnik rozmieszczania"
          value={engineId}
          onChange={(e) => {
            selectEngine(e.target.value);
          }}
          className="w-full appearance-none rounded-sm border border-neutral-400 bg-white py-1 pr-7 pl-2.5 text-sm
                    enabled:cursor-pointer enabled:hover:bg-neutral-200
                    focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-black
                    disabled:border-neutral-300 disabled:text-neutral-400"
        >
          {engines.map((e) => (
            <option key={e.id} value={e.id}>{e.name}</option>
          ))}
        </select>
        <svg
          viewBox="0 0 10 6"
          className="pointer-events-none absolute top-1/2 right-2.5 h-1.5 w-2.5 -translate-y-1/2"
          aria-hidden="true"
        >
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </div>
      <label className="mt-4 flex cursor-pointer items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          checked={showDeformations}
          onChange={(e) => setShowDeformations(e.target.checked)}
          className="cursor-pointer accent-black"
        />
        Pokaż deformacje
      </label>
    </aside>
  );
}