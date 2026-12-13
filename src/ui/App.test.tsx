// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { autoLayoutAtom, dirtyAtom, patternAtom, engineIdAtom } from '../controller/store';
import { App } from './App';
import { backgroundOf, clickAt, nodesOf, renderWithStore } from './test-helpers';
import { FakeWorker } from '../utils/fake-worker';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const isDisabled = (name: string) => (screen.getByRole('button', { name }) as HTMLButtonElement).disabled;
const fact = (label: string) => screen.getByText(label).nextElementSibling?.textContent;
const addAt = (c: HTMLElement, x: number, y: number) => clickAt(backgroundOf(c), 400 + x, 300 + y);

describe('App', () => {
  it('startuje z komunikatem powitalnym i pustymi licznikami', () => {
    renderWithStore(<App />);
    expect(screen.getByText('Kliknij w puste miejsce, aby dodać pierwszy wierzchołek.')).toBeTruthy();
    expect(fact('Wierzchołków')).toBe('0');
    expect(isDisabled('Cofnij')).toBe(true);
    expect(isDisabled('Ponów')).toBe(true);
  });

  it('klik w płótno dodaje wierzchołek i aktualizuje panel oraz status', () => {
    const { container } = renderWithStore(<App />);
    addAt(container, 100, 50);
    expect(nodesOf(container)).toHaveLength(1);
    expect(fact('Wierzchołków')).toBe('1');
    expect(fact('Bieżący')).toBe('ch #1');
    expect(screen.getByText('Dodano wierzchołek i krawędź previous.')).toBeTruthy();
  });

  it('pierwszy słupek jest odrzucony z komunikatem błędu', () => {
    const { container } = renderWithStore(<App />);
    fireEvent.click(screen.getByText('Słupek'));
    addAt(container, 0, 0);
    expect(nodesOf(container)).toHaveLength(0);
    expect(screen.getByText('Wzór zaczyna się od łańcuszka (ch) lub magicznego kółka (mr).')).toBeTruthy();
  });

  it('Cofnij / Ponów działają z przycisków i skrótów klawiszowych', () => {
    const { container } = renderWithStore(<App />);
    addAt(container, 0, 0);
    addAt(container, 100, 0);
    expect(isDisabled('Cofnij')).toBe(false);

    press('Cofnij');
    expect(nodesOf(container)).toHaveLength(1);
    expect(isDisabled('Ponów')).toBe(false);

    press('Ponów');
    expect(nodesOf(container)).toHaveLength(2);

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(nodesOf(container)).toHaveLength(1);
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    expect(nodesOf(container)).toHaveLength(2);
  });

  it('„Usuń ostatni” i „Nowa warstwa”', () => {
    const { container } = renderWithStore(<App />);
    addAt(container, 0, 0);
    addAt(container, 100, 0);
    press('Usuń ostatni');
    expect(nodesOf(container)).toHaveLength(1);
    press('Nowa warstwa');
    expect(fact('Warstwa')).toBe('2');
  });

  it('"Nowy" pyta o potwierdzenie przy niezapisanych zmianach', () => {
    const confirm = vi.spyOn(window, 'confirm');
    const { container } = renderWithStore(<App />);
    addAt(container, 0, 0);

    confirm.mockReturnValue(false);
    press('Nowy');
    expect(nodesOf(container)).toHaveLength(1);

    confirm.mockReturnValue(true);
    press('Nowy');
    expect(nodesOf(container)).toHaveLength(0);
  });

  it('checkbox włącza auto-przeliczanie', async () => {
    const { store } = renderWithStore(<App />);
    const box = screen.getByLabelText('Przeliczaj po każdej zmianie') as HTMLInputElement;
    expect(box.checked).toBe(false);
    await act(async () => { fireEvent.click(box); });
    expect(store.get(autoLayoutAtom)).toBe(true);
    expect(box.checked).toBe(true);
  });

  it('"Rozmieść automatycznie" kończy się komunikatem', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    try {
      const { container, store } = renderWithStore(<App />);
      act(() => { store.set(engineIdAtom, 'smacof'); });
      addAt(container, 0, 0);
      addAt(container, 10, 0);
      fireEvent.click(screen.getByRole('button', { name: 'Rozmieść automatycznie' }));
      expect(await screen.findByText('Układ przeliczony.')).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('"Zapisz" pobiera plik JSON i czyści znacznik zmian', () => {
    let saved: Blob | undefined;
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true, writable: true,
      value: (blob: Blob) => { saved = blob; return 'blob:test'; },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => {} });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const { container, store } = renderWithStore(<App />);
    addAt(container, 0, 0);
    expect(store.get(dirtyAtom)).toBe(true);
    press('Zapisz');

    expect(click).toHaveBeenCalledTimes(1);
    expect(saved?.type).toBe('application/json');
    expect(store.get(dirtyAtom)).toBe(false);
    expect(Object.keys(store.get(patternAtom).stitches)).toHaveLength(1);
  });

  it('eksport pustego wzoru pokazuje komunikat zamiast pobierać plik', () => {
    renderWithStore(<App />);
    expect(screen.queryByRole('button', { name: 'Eksportuj PNG' })).toBeNull();
    press('Eksport');
    press('Eksportuj PNG');
    expect(screen.getByText('Wzór jest pusty - nie ma czego eksportować.')).toBeTruthy();
  });
});
