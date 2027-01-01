import { useEffect, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { geometryAtom, setGeometryAtom } from '../controller/store';
import {
  CATALOG, DEFAULT_GEOMETRY, EDITABLE_STITCHES, GEOMETRY_LIMITS,
  type EditableStitch, type GeometryOverrides,
} from '../model/stitchCatalog';
import { Button } from './Button';

type Draft = Record<EditableStitch, { width: string; height: string }>;

/** Wartości początkowe formularza: zapisane zmiany albo domyślne. */
function toDraft(overrides: GeometryOverrides): Draft {
  const draft = {} as Draft;
  for (const t of EDITABLE_STITCHES) {
    const def = DEFAULT_GEOMETRY[t]!;
    const o = overrides[t];
    draft[t] = { width: String(o?.width ?? def.baseWidth), height: String(o?.height ?? def.baseHeight) };
  }
  return draft;
}

const inputClass = 'w-24 rounded-sm border border-neutral-400 bg-white px-2 py-1';

export function GeometryDialog({ onClose }: { onClose: () => void }) {
  const overrides = useAtomValue(geometryAtom);
  const apply = useSetAtom(setGeometryAtom);
  const [type, setType] = useState<EditableStitch>('sc');
  const [draft, setDraft] = useState<Draft>(() => toDraft(overrides));
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const setField = (field: 'width' | 'height', value: string) => {
    setDraft((d) => ({ ...d, [type]: { ...d[type], [field]: value } }));
    setError('');
  };

  const submit = () => {
    const parsed: GeometryOverrides = {};
    for (const t of EDITABLE_STITCHES) {
      const width = Number(draft[t].width);
      const height = Number(draft[t].height);
      const valid = [width, height].every(
        (v) => Number.isFinite(v) && v >= GEOMETRY_LIMITS.min && v <= GEOMETRY_LIMITS.max,
      );
      if (!valid) {
        setType(t);
        setError(`${CATALOG[t].label}: szerokość i wysokość muszą mieścić się w zakresie ${GEOMETRY_LIMITS.min}–${GEOMETRY_LIMITS.max}.`);
        return;
      }
      parsed[t] = { width, height };
    }
    apply(parsed);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-30 grid place-items-center bg-black/30" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="geometry-title" className="w-96 rounded-sm border border-neutral-400 bg-white p-4 shadow-lg">
        <h2 id="geometry-title" className="mb-1 text-base font-bold">Geometria oczek</h2>
        <p className="mb-3 text-[12.5px] text-neutral-600">
          Wymiary podajemy w szerokościach łańcuszka (1 = szerokość łańcuszka, jednostka bazowa). Łańcuszek, magiczne kółko i otwór mają stałe wymiary.
        </p>

        <label className="mb-2 flex items-center justify-between gap-3">
          <span>Typ oczka</span>
          <select aria-label="Typ oczka" value={type} onChange={(e) => setType(e.target.value as EditableStitch)} className={`${inputClass} w-52`}>
            {EDITABLE_STITCHES.map((t) => <option key={t} value={t}>{CATALOG[t].label} ({t})</option>)}
          </select>
        </label>
        <label className="mb-2 flex items-center justify-between gap-3">
          <span>Szerokość</span>
          <input aria-label="Szerokość" type="number" step="0.1" min={GEOMETRY_LIMITS.min} max={GEOMETRY_LIMITS.max}
            value={draft[type].width} onChange={(e) => setField('width', e.target.value)} className={inputClass} />
        </label>
        <label className="mb-2 flex items-center justify-between gap-3">
          <span>Wysokość</span>
          <input aria-label="Wysokość" type="number" step="0.1" min={GEOMETRY_LIMITS.min} max={GEOMETRY_LIMITS.max}
            value={draft[type].height} onChange={(e) => setField('height', e.target.value)} className={inputClass} />
        </label>

        {error && <p role="alert" className="mb-2 text-red-700">{error}</p>}

        <div className="mt-3 flex justify-between gap-2">
          <Button onClick={() => { setDraft(toDraft({})); setError(''); }}>Przywróć domyślne</Button>
          <span className="flex gap-2">
            <Button onClick={onClose}>Anuluj</Button>
            <Button active onClick={submit}>Zastosuj</Button>
          </span>
        </div>
      </div>
    </div>
  );
}
