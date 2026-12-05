import { useEffect } from 'react';
import { useSetAtom } from 'jotai';
import { redoAtom, selectedTypeAtom, toolAtom, undoAtom, newLayerAtom, recomputeLayoutAtom, removeLastAtom, showDeformationsAtom } from '../controller/store';
import type { Tool } from '../controller/store';
import { PALETTE_TYPES } from '../model/stitchCatalog';

const TOOL_KEYS: Record<string, Tool> = { v: 'vertex', i: 'insertion', l: 'slip-stitch', o: 'surrounding' };

function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
}

export function useKeyboardShortcuts() {
  const setTool = useSetAtom(toolAtom);
  const setType = useSetAtom(selectedTypeAtom);
  const newLayer = useSetAtom(newLayerAtom);
  const recompute = useSetAtom(recomputeLayoutAtom);
  const removeLast = useSetAtom(removeLastAtom);
  const setShowDeformations = useSetAtom(showDeformationsAtom);
  const undo = useSetAtom(undoAtom);
  const redo = useSetAtom(redoAtom);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;   // w polach tekstowych działa zwykłe cofanie
      const key = e.key.toLowerCase();

      // Ctrl/Cmd: cofanie i ponawianie
      if (e.ctrlKey || e.metaKey) {
        if (key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
        else if (key === 'y' || (key === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
        return;                                // pozostałe skróty z Ctrl zostawiamy przeglądarce
      }

      // bez modyfikatorów: tryby i typy oczek
      if (e.altKey || e.repeat) return;

      const tool = TOOL_KEYS[key];
      if (tool) {
        e.preventDefault();
        setTool(tool);
        return;
      }

      if (key === 'r') { e.preventDefault(); void recompute(); return; }
      if (key === 'd') { e.preventDefault(); setShowDeformations((v) => !v); return; }
      if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); removeLast(); return; }
      if (e.key === 'Enter') { e.preventDefault(); newLayer(); return; }

      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= PALETTE_TYPES.length) {
        e.preventDefault();
        setType(PALETTE_TYPES[n - 1]!);
        setTool('vertex');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setTool, setType, undo, redo, recompute, removeLast, newLayer, setShowDeformations]);
}