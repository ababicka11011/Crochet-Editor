// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addVertexAtom, engineIdAtom, selectedTypeAtom, toolAtom } from '../controller/store';
import { Palette } from './Palette';
import { renderWithStore } from './test-helpers';
import { DEFAULT_ENGINE_ID, ENGINES } from '../contracts/Layout';
import { WorkerLayoutEngine } from '../layout/engines/workerLayoutEngine';

afterEach(cleanup);

const fact = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

describe('Palette', () => {
  it('pokazuje wszystkie tryby i typy wierzchołków', () => {
    renderWithStore(<Palette />);
    // nazwa przycisku zawiera teraz też skrót klawiszowy
    for (const name of [/^Wierzchołki/, /^Krawędź: insert/, /^Krawędź: slip stitch/, /^Otwór/]) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    for (const label of ['Łańcuszek', 'Półsłupek', 'Słupek półpodwójny', 'Słupek', 'Słupek podwójny', 'Magiczne kółko']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    // "Otwór" jest już tylko trybem, a nie typem wierzchołka
    expect(screen.getAllByText('Otwór')).toHaveLength(1);
  });

  it('wybór typu ustawia typ wierzchołka i wraca do trybu "Wierzchołki"', () => {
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

describe('Palette - wybór silnika rozmieszczania', () => {
  const otherEngineId = () => ENGINES.find((e) => e.id !== DEFAULT_ENGINE_ID)!.id;
  
  afterEach(() => vi.restoreAllMocks());

  it('pokazuje wszystkie silniki z rejestru, w kolejności', () => {
    renderWithStore(<Palette />);
    const options = screen.getAllByRole<HTMLOptionElement>('option');
    expect(options.map((o) => o.value)).toEqual(ENGINES.map((e) => e.id));
    expect(options.map((o) => o.textContent)).toEqual(ENGINES.map((e) => e.name));
  });

  it('domyślnie zaznaczony jest silnik domyślny', () => {
    renderWithStore(<Palette />);
    const select = screen.getByRole<HTMLSelectElement>('combobox');
    expect(select.value).toBe(DEFAULT_ENGINE_ID);
  });

  it('wybór z listy zmienia silnik w kontrolerze', () => {
    const { store } = renderWithStore(<Palette />);
    const select = screen.getByRole<HTMLSelectElement>('combobox');
    fireEvent.change(select, { target: { value: otherEngineId() } });
    expect(store.get(engineIdAtom)).toBe(otherEngineId());
    expect(select.value).toBe(otherEngineId());
  });

  it('wybór innego silnika uruchamia przeliczenie układu tym silnikiem', () => {
    const spy = vi.spyOn(WorkerLayoutEngine.prototype, 'computeLayout');
    renderWithStore(<Palette />);
    const select = screen.getByRole<HTMLSelectElement>('combobox');
    fireEvent.change(select, { target: { value: otherEngineId() } });
    expect(spy).toHaveBeenCalledTimes(1);
    expect((spy.mock.contexts[0] as WorkerLayoutEngine).id).toBe(otherEngineId());
  });

  it('wybór tego samego silnika nie uruchamia przeliczenia', () => {
    const spy = vi.spyOn(WorkerLayoutEngine.prototype, 'computeLayout');
    renderWithStore(<Palette />);
    const select = screen.getByRole<HTMLSelectElement>('combobox');
    fireEvent.change(select, { target: { value: DEFAULT_ENGINE_ID } });
    expect(spy).not.toHaveBeenCalled();
  });

  it('lista odzwierciedla zmianę silnika spoza palety', () => {
    const { store } = renderWithStore(<Palette />);
    const select = screen.getByRole<HTMLSelectElement>('combobox');
    act(() => store.set(engineIdAtom, otherEngineId()));
    expect(select.value).toBe(otherEngineId());
  });

  it('lista jest aktywna', () => {
    renderWithStore(<Palette />);
    const select = screen.getByRole<HTMLSelectElement>('combobox');
    expect(select.disabled).toBe(false);
  });

  it('strzałka jest ukryta przed czytnikami ekranu i nie przechwytuje kliknięć', () => {
    renderWithStore(<Palette />);
    const select = screen.getByRole<HTMLSelectElement>('combobox');
    const arrow = select.parentElement!.querySelector('svg')!;
    expect(arrow.getAttribute('aria-hidden')).toBe('true');
    expect(arrow.getAttribute('class')).toContain('pointer-events-none');
  });
});
