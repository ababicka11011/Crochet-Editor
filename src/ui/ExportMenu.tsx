import { useEffect, useRef, useState } from 'react';
import { Button } from './Button';

export const EXPORT_FORMATS = [
  { format: 'svg', label: 'SVG', file: 'graf.svg' },
  { format: 'png', label: 'PNG', file: 'graf.png' },
  { format: 'jpeg', label: 'JPG', file: 'graf.jpg' },
  { format: 'pdf', label: 'PDF', file: 'graf.pdf' },
] as const;

export type ExportItem = (typeof EXPORT_FORMATS)[number];

export function ExportMenu({ onExport }: { onExport: (item: ExportItem) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span ref={root} className="relative">
      <Button aria-expanded={open} aria-controls="export-menu" onClick={() => setOpen((o) => !o)}>
        Eksport <span aria-hidden="true">▾</span>
      </Button>
      {open && (
        <div
          id="export-menu"
          className="absolute top-full left-0 z-20 mt-1 grid min-w-28 gap-1 rounded-sm border border-neutral-300 bg-white p-1 shadow"
        >
          {EXPORT_FORMATS.map((item) => (
            <Button
              key={item.format}
              aria-label={`Eksportuj ${item.label}`}
              className="text-left"
              onClick={() => { setOpen(false); onExport(item); }}
            >
              {item.label}
            </Button>
          ))}
        </div>
      )}
    </span>
  );
}