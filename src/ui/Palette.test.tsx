// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { addVertexAtom, selectedTypeAtom, toolAtom } from '../controller/store';
import { Palette } from './Palette';
import { renderWithStore } from './test-helpers';

afterEach(cleanup);

const fact = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

describe('Palette', () => {
  it('pokazuje wszystkie tryby i typy wierzchołków (w tym otwór)', () => {
    renderWithStore(<Palette />);
    // nazwa przycisku zawiera teraz też skrót klawiszowy
    for (const name of [/^Wierzchołki/, /^Krawędź: insert/, /^Krawędź: slip stitch/, /^Otwór/]) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    for (const label of ['Łańcuszek', 'Półsłupek', 'Słupek półpodwójny', 'Słupek', 'Słupek podwójny', 'Magiczne kółko']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    // "Otwór" jest i trybem, i typem wierzchołka
    expect(screen.getAllByText('Otwór')).toHaveLength(2);
  });

  it('wybór typu ustawia typ wierzchołka i wraca do trybu „Wierzchołki”', () => {
    const { store } = renderWithStore(<Palette />);
    act(() => { store.set(toolAtom, 'insertion'); });
    fireEvent.click(screen.getByText('Słupek'));
    expect(store.get(selectedTypeAtom)).toBe('dc');
    expect(store.get(toolAtom)).toBe('vertex');
  });

  it('przyciski trybów zmieniają tryb i podpowiedź', () => {
    const { store } = renderWithStore(<Palette />);
    fireEvent.click(screen.getByRole('button', { name: /^Krawędź: slip stitch/ }));
    expect(store.get(toolAtom)).toBe('slip-stitch');
    expect(screen.getByText(/Zacznij od bieżącego wierzchołka/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Otwór/ }));
    expect(store.get(toolAtom)).toBe('surrounding');
    expect(screen.getByText(/pierwszy i ostatni łańcuszek/)).toBeTruthy();
  });

  it('liczniki odzwierciedlają stan wzoru', () => {
    const { store } = renderWithStore(<Palette />);
    expect(fact('Wierzchołków')).toBe('0');
    expect(fact('Bieżący')).toBe('-');
    act(() => {
      store.set(selectedTypeAtom, 'ch');
      store.set(addVertexAtom, { x: 0, y: 0 });
      store.set(addVertexAtom, { x: 60, y: 0 });
    });
    expect(fact('Wierzchołków')).toBe('2');
    expect(fact('Krawędzi')).toBe('1');
    expect(fact('Bieżący')).toBe('ch #2');
    expect(fact('Warstwa')).toBe('1');
  });
});
