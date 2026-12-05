// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { layoutAtom, patternAtom, selectedTypeAtom, toolAtom } from '../controller/store';
import { Canvas } from './Canvas';
import { backgroundOf, clickAt, nodesOf, renderWithStore, svgOf, viewOf } from './test-helpers';

afterEach(cleanup);

// Widok startowy: translate(400 300) scale(1), więc punkt (cx, cy) ekranu = świat (cx - 400, cy - 300).
const OX = 400;
const OY = 300;

function setup() {
  return renderWithStore(<main><Canvas /></main>);
}
type Ctx = ReturnType<typeof setup>;

const addVertexAt = (r: Ctx, x: number, y: number) => clickAt(backgroundOf(r.container), OX + x, OY + y);
const edges = (r: Ctx) => r.store.get(patternAtom).edges;
const connect = (r: Ctx, from: number, to: number) => {
  const nodes = nodesOf(r.container);
  fireEvent.pointerDown(nodes[from]!, { buttons: 1 });
  fireEvent.pointerUp(nodes[to]!);
};

describe('Canvas: wierzchołki', () => {
  it('klik w puste miejsce dodaje wierzchołek dokładnie tam', () => {
    const r = setup();
    addVertexAt(r, 100, 50);
    const nodes = nodesOf(r.container);
    expect(nodes).toHaveLength(1);
    expect(nodes[0]!.getAttribute('transform')).toBe('translate(100 50)');
    expect(r.container.textContent).toContain('ch');
  });

  it('kolejny wierzchołek dostaje krawędź previous', () => {
    const r = setup();
    addVertexAt(r, 0, 0);
    addVertexAt(r, 100, 0);
    expect(svgOf(r.container).querySelectorAll('path[marker-end="url(#arr-previous)"]')).toHaveLength(1);
  });

  // outdated
  // it('otwór pokazuje się jako "h"', () => {
  //   const r = setup();
  //   addVertexAt(r, 0, 0);
  //   act(() => { r.store.set(selectedTypeAtom, 'hole'); });
  //   addVertexAt(r, 100, 100);
  //   expect(screen.getByText('h')).toBeTruthy();
  // });

  it('otwór jest rysowany jako mały przerywany okrąg, bez etykiety', () => {
    const r = setup();
    addVertexAt(r, 0, 0);
    addVertexAt(r, 100, 0);
    act(() => { r.store.set(toolAtom, 'surrounding'); });
    fireEvent.doubleClick(nodesOf(r.container)[0]!);
    const hole = nodesOf(r.container)[2]!;
    expect(hole.querySelector('title')?.textContent).toContain('hole');
    expect(hole.querySelector('text')).toBeNull();
    expect(hole.querySelector('circle[stroke-dasharray="3 2"]')).not.toBeNull();
  });

  it('klik w istniejący wierzchołek w trybie "Wierzchołki" niczego nie dodaje', () => {
    const r = setup();
    addVertexAt(r, 0, 0);
    const node = nodesOf(r.container)[0]!;
    fireEvent.pointerDown(node, { clientX: OX, clientY: OY, buttons: 1 });
    fireEvent.pointerUp(node, { clientX: OX, clientY: OY });
    expect(nodesOf(r.container)).toHaveLength(1);
  });

  it('przeciągnięcie przesuwa wierzchołek i zapisuje jeden krok historii', () => {
    const r = setup();
    addVertexAt(r, 0, 0);
    const node = nodesOf(r.container)[0]!;
    fireEvent.pointerDown(node, { clientX: 400, clientY: 300, buttons: 1 });
    fireEvent.pointerMove(svgOf(r.container), { clientX: 520, clientY: 380, buttons: 1 });
    fireEvent.pointerUp(svgOf(r.container), { clientX: 520, clientY: 380 });
    expect(nodesOf(r.container)[0]!.getAttribute('transform')).toBe('translate(120 80)');
    expect(r.store.get(layoutAtom).placements['s0']).toMatchObject({ x: 120, y: 80 });
  });
});

describe('Canvas: widok', () => {
  it('przeciągnięcie tła przesuwa widok i nie dodaje wierzchołka', () => {
    const r = setup();
    fireEvent.pointerDown(backgroundOf(r.container), { clientX: 500, clientY: 350, buttons: 1 });
    fireEvent.pointerMove(svgOf(r.container), { clientX: 560, clientY: 350, buttons: 1 });
    fireEvent.pointerUp(svgOf(r.container), { clientX: 560, clientY: 350 });
    expect(nodesOf(r.container)).toHaveLength(0);
    expect(viewOf(r.container).getAttribute('transform')).toBe('translate(460 300) scale(1)');
  });

  it('kółko myszy i przyciski zmieniają przybliżenie', () => {
    const r = setup();
    expect(screen.getByText('100%')).toBeTruthy();
    fireEvent.wheel(svgOf(r.container), { deltaY: -100, clientX: 400, clientY: 300 });
    expect(screen.getByText('110%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Oddal' }));
    expect(screen.getByText(/^(8[0-9])%$/)).toBeTruthy();
  });

  it('przybliżenie względem kursora zachowuje punkt pod kursorem', () => {
    const r = setup();
    fireEvent.wheel(svgOf(r.container), { deltaY: -100, clientX: 400, clientY: 300 });
    // punkt (400, 300) leży w początku widoku, więc przesunięcie się nie zmienia
    expect(viewOf(r.container).getAttribute('transform')).toMatch(/^translate\(400 300\) scale\(1\.1/);
  });
});

describe('Canvas: krawędzie', () => {
  function withStitches(r: Ctx) {
    addVertexAt(r, 0, 0);
    addVertexAt(r, 100, 0);
    act(() => { r.store.set(selectedTypeAtom, 'sc'); });
    addVertexAt(r, 50, 100);
  }

  it('insert: przeciągnięcie od oczka do punktu wbicia', () => {
    const r = setup();
    withStitches(r);
    act(() => { r.store.set(toolAtom, 'insertion'); });
    connect(r, 2, 0);
    expect(edges(r).filter((e) => e.kind === 'insertion')).toHaveLength(1);
    expect(svgOf(r.container).querySelectorAll('path[marker-end="url(#arr-insertion)"]')).toHaveLength(1);
  });

  it('insert: klik-klik (źródło, potem cel)', () => {
    const r = setup();
    withStitches(r);
    act(() => { r.store.set(toolAtom, 'insertion'); });
    const nodes = nodesOf(r.container);
    clickAt(nodes[2]!, 450, 400);
    clickAt(nodes[0]!, 400, 300);
    expect(edges(r).filter((e) => e.kind === 'insertion')).toHaveLength(1);
  });

  it('Escape anuluje zaczętą krawędź', () => {
    const r = setup();
    withStitches(r);
    act(() => { r.store.set(toolAtom, 'insertion'); });
    const nodes = nodesOf(r.container);
    clickAt(nodes[2]!, 450, 400); // początek krawędzi
    fireEvent.keyDown(window, { key: 'Escape' });
    clickAt(nodes[0]!, 400, 300); // teraz to NOWY początek, nie koniec
    expect(edges(r).filter((e) => e.kind === 'insertion')).toHaveLength(0);
  });

  it('zmiana trybu anuluje zaczętą krawędź', () => {
    const r = setup();
    withStitches(r);
    act(() => { r.store.set(toolAtom, 'insertion'); });
    clickAt(nodesOf(r.container)[2]!, 450, 400);
    act(() => { r.store.set(toolAtom, 'slip-stitch'); });
    act(() => { r.store.set(toolAtom, 'insertion'); });
    clickAt(nodesOf(r.container)[0]!, 400, 300);
    expect(edges(r).filter((e) => e.kind === 'insertion')).toHaveLength(0);
  });

  it('slip stitch przenosi bieżący wierzchołek na cel', () => {
    const r = setup();
    addVertexAt(r, 0, 0);
    addVertexAt(r, 100, 0);
    addVertexAt(r, 200, 0);
    act(() => { r.store.set(toolAtom, 'slip-stitch'); });
    connect(r, 2, 0);
    expect(r.store.get(patternAtom).cursor).toBe('s0');
    expect(svgOf(r.container).textContent).toContain('sl st');
  });

  // outdated
  // it('surrounding łączy otwór z oczkami brzegu', () => {
  //   const r = setup();
  //   addVertexAt(r, 0, 0);
  //   addVertexAt(r, 100, 0);
  //   act(() => { r.store.set(selectedTypeAtom, 'hole'); });
  //   addVertexAt(r, 50, 100);
  //   act(() => { r.store.set(toolAtom, 'surrounding'); });
  //   connect(r, 2, 0);
  //   connect(r, 2, 1);
  //   expect(edges(r).filter((e) => e.kind === 'surrounding')).toHaveLength(2);
  // });

  it('tryb "Otwór": od pierwszego do ostatniego łańcuszka tworzy otwór z krawędziami surrounding', () => {
    const r = setup();
    addVertexAt(r, 0, 0);
    addVertexAt(r, 100, 0);
    addVertexAt(r, 200, 0);
    act(() => { r.store.set(toolAtom, 'surrounding'); });
    connect(r, 0, 2);
    const hole = Object.values(r.store.get(patternAtom).stitches).find((s) => s.type === 'hole');
    expect(hole).toBeTruthy();
    expect(edges(r).filter((e) => e.kind === 'surrounding')).toHaveLength(3);
  });

  it('tryb "Otwór": dwukrotne kliknięcie łańcuszka tworzy otwór pod nim', () => {
    const r = setup();
    addVertexAt(r, 0, 0);
    addVertexAt(r, 100, 0);
    act(() => { r.store.set(toolAtom, 'surrounding'); });
    fireEvent.doubleClick(nodesOf(r.container)[1]!);
    const hole = Object.values(r.store.get(patternAtom).stitches).find((s) => s.type === 'hole');
    expect(hole?.surroundingNodes).toEqual(['s1']);
  });

  it('niedozwolona krawędź nie powstaje', () => {
    const r = setup();
    addVertexAt(r, 0, 0);
    addVertexAt(r, 100, 0);
    act(() => { r.store.set(toolAtom, 'insertion'); });
    connect(r, 0, 1); // ch nie może się wbijać
    expect(edges(r).filter((e) => e.kind === 'insertion')).toHaveLength(0);
  });
});
