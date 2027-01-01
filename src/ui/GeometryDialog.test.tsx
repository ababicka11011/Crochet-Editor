// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { geometryAtom } from '../controller/store';
import { STITCH_GEOMETRY, applyGeometry } from '../model/stitchCatalog';
import { GeometryDialog } from './GeometryDialog';
import { renderWithStore } from './test-helpers';

afterEach(() => {
  cleanup();
  applyGeometry({});
  localStorage.clear();
});

const setValue = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('GeometryDialog', () => {
  it('pokazuje wartości domyślne wybranego oczka i przełącza typ', () => {
    renderWithStore(<GeometryDialog onClose={() => {}} />);
    expect((screen.getByLabelText('Wysokość') as HTMLInputElement).value).toBe('1'); // sc
    fireEvent.change(screen.getByLabelText('Typ oczka'), { target: { value: 'dc' } });
    expect((screen.getByLabelText('Wysokość') as HTMLInputElement).value).toBe('2');
  });

  it('„Zastosuj” zapisuje nowe wymiary i zamyka okno', () => {
    const onClose = vi.fn();
    const { store } = renderWithStore(<GeometryDialog onClose={onClose} />);
    fireEvent.change(screen.getByLabelText('Typ oczka'), { target: { value: 'dc' } });
    setValue('Szerokość', '1.5');
    setValue('Wysokość', '3');
    fireEvent.click(screen.getByRole('button', { name: 'Zastosuj' }));

    expect(store.get(geometryAtom).dc).toEqual({ width: 1.5, height: 3 });
    expect(STITCH_GEOMETRY.dc).toMatchObject({ baseWidth: 1.5, baseHeight: 3 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('wartości ułamkowe są akceptowane', () => {
    const { store } = renderWithStore(<GeometryDialog onClose={() => {}} />);
    setValue('Wysokość', '1.5');
    fireEvent.click(screen.getByRole('button', { name: 'Zastosuj' }));
    expect(store.get(geometryAtom).sc?.height).toBe(1.5);
  });

  it('niepoprawne wartości pokazują błąd i niczego nie zmieniają', () => {
    const onClose = vi.fn();
    const { store } = renderWithStore(<GeometryDialog onClose={onClose} />);
    setValue('Wysokość', '0');
    fireEvent.click(screen.getByRole('button', { name: 'Zastosuj' }));

    expect(screen.getByRole('alert').textContent).toContain('zakresie');
    expect(store.get(geometryAtom)).toEqual({});
    expect(STITCH_GEOMETRY.sc?.baseHeight).toBe(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('"Przywróć domyślne" cofa edycję w formularzu, a „Anuluj” zamyka bez zapisu', () => {
    const onClose = vi.fn();
    const { store } = renderWithStore(<GeometryDialog onClose={onClose} />);
    setValue('Wysokość', '4');
    fireEvent.click(screen.getByRole('button', { name: 'Przywróć domyślne' }));
    expect((screen.getByLabelText('Wysokość') as HTMLInputElement).value).toBe('1');
    setValue('Wysokość', '4');
    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(store.get(geometryAtom)).toEqual({});
  });

  it('Escape zamyka okno', () => {
    const onClose = vi.fn();
    renderWithStore(<GeometryDialog onClose={onClose} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
