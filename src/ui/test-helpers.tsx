import { fireEvent, render } from '@testing-library/react';
import { Provider, createStore } from 'jotai';
import type { ReactElement } from 'react';

/** Renderuje komponent z izolowanym store Jotai (każdy test ma własny stan). */
export function renderWithStore(ui: ReactElement) {
  const store = createStore();
  const utils = render(<Provider store={store}>{ui}</Provider>);
  return { store, ...utils };
}

/** Płótno z grafem (komponenty renderujemy wewnątrz <main>). */
export const svgOf = (c: HTMLElement) => c.querySelector('main svg') as SVGSVGElement;

const childOf = (c: HTMLElement, tag: string) =>
  Array.from(svgOf(c).children).find((e) => e.tagName.toLowerCase() === tag) as SVGElement;

/** Przezroczysty prostokąt tła (przesuwanie widoku, dodawanie wierzchołków). */
export const backgroundOf = (c: HTMLElement) => childOf(c, 'rect');

/** Grupa ze współrzędnymi widoku (translate + scale). */
export const viewOf = (c: HTMLElement) => childOf(c, 'g');

/** Grupy wierzchołków (każdy ma <title>), w kolejności dodania. */
export const nodesOf = (c: HTMLElement) =>
  Array.from(svgOf(c).querySelectorAll('title')).map((t) => t.parentElement as unknown as SVGGElement);

/** Kliknięcie = pointerdown + pointerup w tym samym miejscu (w jsdom getBoundingClientRect = 0). */
export function clickAt(el: Element, x: number, y: number) {
  fireEvent.pointerDown(el, { clientX: x, clientY: y, buttons: 1 });
  fireEvent.pointerUp(el, { clientX: x, clientY: y });
}
