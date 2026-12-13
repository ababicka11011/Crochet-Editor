import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Buffer } from 'node:buffer';

// ---- pomocniki ------------------------------------------------------------
const canvas = (page: Page) => page.locator('main svg');
const nodes = (page: Page) => canvas(page).locator('g:has(> title)');
const edges = (page: Page, kind: string) =>
  canvas(page).locator(`path[marker-end="url(#arr-${kind})"]`);
const footer = (page: Page) => page.locator('footer');

/** Klik w puste miejsce płótna (współrzędne względem płótna) = dodanie wierzchołka. */
const addAt = (page: Page, x: number, y: number) => canvas(page).click({ position: { x, y } });
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const pickType = (page: Page, label: string) => page.getByText(label, { exact: true }).click();
const pickTool = (page: Page, label: string) =>
  page.locator('aside').getByRole('button', { name: new RegExp(`^${label}`) }).click();

async function centre(l: Locator) {
  const b = await l.boundingBox();
  if (!b) throw new Error('Element nie jest widoczny');
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Przeciągnięcie myszą od środka jednego elementu do środka drugiego. */
async function dragBetween(page: Page, from: Locator, to: Locator) {
  const a = await centre(from);
  const b = await centre(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
}

const distance = async (a: Locator, b: Locator) => {
  const p = await centre(a);
  const q = await centre(b);
  return Math.hypot(p.x - q.x, p.y - q.y);
};

test.beforeEach(async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
});

const engineSelect = (page: Page) => page.getByRole('combobox', { name: 'Silnik rozmieszczania' });

/** Zbiera błędy z konsoli, wyjątki strony i nieudane żądania (np. 404 workera). */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => errors.push(`${r.url()}: ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  return errors;
}

/** Łańcuch n wierzchołków klikniętych w odstępie 40 px (krócej niż odległość docelowa). */
async function chainOf(page: Page, n: number) {
  for (let i = 0; i < n; i++) await addAt(page, 150 + i * 40, 200);
}

// ---- testy ----------------------------------------------------------------

test('aplikacja się ładuje i pokazuje panel oraz pusty graf', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Tryb' })).toBeVisible();
  await expect(nodes(page)).toHaveCount(0);
  await expect(footer(page)).toHaveText('Kliknij w puste miejsce, aby dodać pierwszy wierzchołek.');
});

test('dodawanie wierzchołków tworzy krawędzie previous', async ({ page }) => {
  await addAt(page, 150, 150);
  await addAt(page, 300, 150);
  await addAt(page, 450, 150);
  await expect(nodes(page)).toHaveCount(3);
  await expect(edges(page, 'previous')).toHaveCount(2);
  await expect(footer(page)).toHaveText('Dodano wierzchołek i krawędź previous.');
});

test('pierwszy wierzchołek typu "słupek" jest odrzucony z komunikatem', async ({ page }) => {
  await pickType(page, 'Słupek');
  await addAt(page, 200, 200);
  await expect(nodes(page)).toHaveCount(0);
  await expect(footer(page)).toHaveText('Wzór zaczyna się od łańcuszka (ch) lub magicznego kółka (mr).');
});

test('insert: przeciągnięcie od oczka do punktu wbicia', async ({ page }) => {
  await addAt(page, 150, 150);
  await addAt(page, 300, 150);
  await pickType(page, 'Półsłupek');
  await addAt(page, 225, 300);
  await pickTool(page, 'Krawędź: insert');
  await dragBetween(page, nodes(page).nth(2), nodes(page).nth(0));
  await expect(edges(page, 'insertion')).toHaveCount(1);
  await expect(footer(page)).toHaveText('Dodano krawędź insert.');
});

test('insert: niedozwolone wbicie łańcuszka daje komunikat', async ({ page }) => {
  await addAt(page, 150, 150);
  await addAt(page, 300, 150);
  await pickTool(page, 'Krawędź: insert');
  await dragBetween(page, nodes(page).nth(1), nodes(page).nth(0));
  await expect(edges(page, 'insertion')).toHaveCount(0);
  await expect(footer(page)).toContainText('nie jest wbijane');
});

test('slip stitch przenosi bieżący wierzchołek', async ({ page }) => {
  for (const x of [150, 300, 450]) await addAt(page, x, 150);
  const current = page.locator('dt', { hasText: 'Bieżący' }).locator('xpath=following-sibling::dd[1]');
  await expect(current).toHaveText('ch #3');
  await pickTool(page, 'Krawędź: slip stitch');
  await dragBetween(page, nodes(page).nth(2), nodes(page).nth(0));
  await expect(edges(page, 'slip-stitch')).toHaveCount(1);
  await expect(current).toHaveText('ch #1');
});

// outdated przez zmiany z wierzchołkiem hole
// test('otwór i krawędzie surrounding', async ({ page }) => {
//   for (const x of [150, 300, 450]) await addAt(page, x, 150);
//   await pickType(page, 'Otwór');
//   await addAt(page, 300, 320);
//   await expect(canvas(page).getByText('h', { exact: true })).toBeVisible();
//   // otwór nie zmienia bieżącego wierzchołka
//   const current = page.locator('dt', { hasText: 'Bieżący' }).locator('xpath=following-sibling::dd[1]');
//   await expect(current).toHaveText('ch #3');

//   await press(page, 'Krawędź: surrounding');
//   for (const i of [0, 1, 2]) await dragBetween(page, nodes(page).nth(3), nodes(page).nth(i));
//   await expect(edges(page, 'surrounding')).toHaveCount(3);
//   await expect(edges(page, 'previous')).toHaveCount(2); // otwór nie ma previous
// });

test('tryb "Otwór" tworzy otwór pod łukiem łańcuszków z krawędziami surrounding', async ({ page }) => {
  for (const x of [150, 300, 450, 600]) await addAt(page, x, 150);
  await pickTool(page, 'Otwór');
  await dragBetween(page, nodes(page).nth(0), nodes(page).nth(3));

  await expect(nodes(page)).toHaveCount(5);
  await expect(nodes(page).nth(4).locator('title')).toHaveText(/^hole #5/);
  await expect(edges(page, 'surrounding')).toHaveCount(4);
  await expect(edges(page, 'previous')).toHaveCount(3); // otwór nie ma previous
  // otwór nie zmienia bieżącego wierzchołka
  const current = page.locator('dt', { hasText: 'Bieżący' }).locator('xpath=following-sibling::dd[1]');
  await expect(current).toHaveText('ch #4');
});

test('tryb "Otwór": podwójne kliknięcie łańcuszka tworzy otwór pod nim', async ({ page }) => {
  for (const x of [150, 300, 450]) await addAt(page, x, 150);
  await pickTool(page, 'Otwór');
  await nodes(page).nth(1).dblclick();
  await expect(nodes(page)).toHaveCount(4);
  await expect(nodes(page).nth(3).locator('title')).toHaveText(/^hole #4/);
  await expect(footer(page)).toContainText('Utworzono otwór');
});

test('podwójne kliknięcie oczka w trybie "Wierzchołki" dodaje oczko wbite w nie', async ({ page }) => {
  for (const x of [150, 300, 450]) await addAt(page, x, 150);
  await pickType(page, 'Półsłupek');
  await nodes(page).nth(0).dblclick();
  await expect(nodes(page)).toHaveCount(4);
  await expect(edges(page, 'insertion')).toHaveCount(1);
  await expect(edges(page, 'previous')).toHaveCount(3);
  await expect(footer(page)).toHaveText('Dodano oczko wbite w wskazane oczko.');
});

test('cofnij i ponów: przyciski i skróty klawiszowe', async ({ page }) => {
  await addAt(page, 150, 150);
  await addAt(page, 300, 150);
  await press(page, 'Cofnij');
  await expect(nodes(page)).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(nodes(page)).toHaveCount(0);
  await page.keyboard.press('Control+y');
  await expect(nodes(page)).toHaveCount(1);
  await press(page, 'Ponów');
  await expect(nodes(page)).toHaveCount(2);
});

test('przeciąganie przesuwa wierzchołek, a cofnięcie przywraca pozycję', async ({ page }) => {
  await addAt(page, 200, 200);
  const node = nodes(page).first();
  const before = await centre(node);
  await page.mouse.move(before.x, before.y);
  await page.mouse.down();
  await page.mouse.move(before.x + 50, before.y + 25, { steps: 4 });
  await page.mouse.move(before.x + 100, before.y + 50, { steps: 4 });
  await page.mouse.up();

  await expect.poll(async () => Math.abs((await centre(node)).x - before.x - 100)).toBeLessThan(2);
  await expect.poll(async () => Math.abs((await centre(node)).y - before.y - 50)).toBeLessThan(2);
  await expect(nodes(page)).toHaveCount(1); // przeciągnięcie nie dodało wierzchołka

  await press(page, 'Cofnij');
  await expect.poll(async () => Math.abs((await centre(node)).x - before.x)).toBeLessThan(2);
});

test('przeciągnięcie tła przesuwa widok i nie dodaje wierzchołka', async ({ page }) => {
  await addAt(page, 200, 200);
  const node = nodes(page).first();
  const before = await centre(node);
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('brak płótna');
  await page.mouse.move(box.x + 600, box.y + 400);
  await page.mouse.down();
  await page.mouse.move(box.x + 650, box.y + 400, { steps: 4 });
  await page.mouse.move(box.x + 700, box.y + 400, { steps: 4 });
  await page.mouse.up();

  await expect.poll(async () => Math.abs((await centre(node)).x - before.x - 100)).toBeLessThan(2);
  await expect(nodes(page)).toHaveCount(1);
});

test('przybliżanie kółkiem myszy i przyciskami', async ({ page }) => {
  await expect(page.getByText('100%')).toBeVisible();
  await canvas(page).hover();
  await page.mouse.wheel(0, -100);
  await expect(page.getByText('110%')).toBeVisible();
  await page.getByRole('button', { name: 'Przybliż' }).click();
  await expect(page.getByText('110%')).toHaveCount(0);
});

test('zapis i ponowne wczytanie projektu zachowuje wzór i pozycje (NFR-R1)', async ({ page }) => {
  await addAt(page, 150, 150);
  await addAt(page, 300, 220);
  const before = await centre(nodes(page).nth(1));

  const dir = await mkdtemp(join(tmpdir(), 'crochet-'));
  const file = join(dir, 'wzor.json');
  const [download] = await Promise.all([page.waitForEvent('download'), press(page, 'Zapisz')]);
  await download.saveAs(file);
  const saved = JSON.parse(await readFile(file, 'utf8'));
  expect(saved.version).toBe('1.1');
  expect(saved.pattern.stitches).toHaveLength(2);

  await press(page, 'Nowy');
  await expect(nodes(page)).toHaveCount(0);

  await page.locator('input[type=file]').setInputFiles(file);
  await expect(nodes(page)).toHaveCount(2);
  await expect(footer(page)).toHaveText('Wczytano projekt.');
  const after = await centre(nodes(page).nth(1));
  expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
});

test('niepoprawny plik projektu nie zmienia wzoru i nie powoduje awarii (NFR-R2)', async ({ page }) => {
  await addAt(page, 150, 150);
  await page.locator('input[type=file]').setInputFiles({
    name: 'zly.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{ zepsuty'),
  });
  await expect(footer(page)).toHaveText('Plik nie jest poprawnym JSON-em.');
  await expect(nodes(page)).toHaveCount(1);
});

test('eksport SVG pobiera plik z całym grafem', async ({ page }) => {
  await addAt(page, 150, 150);
  await addAt(page, 300, 150);
  const dir = await mkdtemp(join(tmpdir(), 'crochet-'));
  const file = join(dir, 'graf.svg');
  await press(page, 'Eksport'); // otwórz menu
  const [download] = await Promise.all([page.waitForEvent('download'), press(page, 'Eksportuj SVG')]);
  expect(download.suggestedFilename()).toBe('graf.svg');
  await download.saveAs(file);
  const svg = await readFile(file, 'utf8');
  expect(svg.startsWith('<svg')).toBe(true);
  expect((svg.match(/<circle/g) ?? []).length).toBe(2);
});

test('automatyczne przeliczanie układu po każdej zmianie', async ({ page }) => {
  await page.getByLabel('Przeliczaj po każdej zmianie').check();
  await addAt(page, 200, 200);
  await addAt(page, 240, 200); // kliknięto w odległości 40 px
  const a = nodes(page).nth(0);
  const b = nodes(page).nth(1);
  // odległość docelowa to 50 jednostek (przybliżenie 100%)
  await expect.poll(() => distance(a, b)).toBeGreaterThan(48);
  await expect.poll(() => distance(a, b)).toBeLessThan(52);
});

test('ręczne "Rozmieść automatycznie" przelicza układ', async ({ page }) => {
  await addAt(page, 200, 200);
  await addAt(page, 240, 200);
  await press(page, 'Rozmieść automatycznie');
  await expect(footer(page)).toHaveText('Układ przeliczony.');
  await expect.poll(() => distance(nodes(page).nth(0), nodes(page).nth(1))).toBeGreaterThan(48);
});

// Testy dotyczące silników rozmieszczania

test('każdy silnik przelicza układ w Web Workerze bez błędów', async ({ page }) => {
  const errors = trackErrors(page);
  await chainOf(page, 5);

  const names = await engineSelect(page).locator('option').allTextContents();
  expect(names.length).toBeGreaterThanOrEqual(2);

  for (const name of names) {
    await engineSelect(page).selectOption({ label: name });
    await press(page, 'Rozmieść automatycznie');
    await expect(footer(page), `silnik: ${name}`).toHaveText('Układ przeliczony.');
    const d = await distance(nodes(page).nth(0), nodes(page).nth(1));
    expect(Math.abs(d - 50), `silnik: ${name}`).toBeLessThan(10);
  }

  await expect.poll(() => page.workers().some((w) => w.url().includes('layout.worker'))).toBe(true);
  expect(errors).toEqual([]);
});

test('zmiana silnika przelicza układ, a cofnięcie usuwa ostatnie oczko, nie układ', async ({ page }) => {
  await chainOf(page, 3);
  const before = await distance(nodes(page).nth(0), nodes(page).nth(1));

  const other = (await engineSelect(page).locator('option').allTextContents())[1]!;
  await engineSelect(page).selectOption({ label: other });
  await expect.poll(() => distance(nodes(page).nth(0), nodes(page).nth(1))).not.toBeCloseTo(before, 0);

  await press(page, 'Cofnij');
  await expect(nodes(page)).toHaveCount(2);
});

test('ponowne przeliczenie gotowego układu prawie go nie zmienia', async ({ page }) => {
  await chainOf(page, 6);
  for (const name of await engineSelect(page).locator('option').allTextContents()) {
    await engineSelect(page).selectOption({ label: name });
    await press(page, 'Rozmieść automatycznie');
    await expect(footer(page)).toHaveText('Układ przeliczony.');
    const first = await Promise.all([0, 5].map((i) => centre(nodes(page).nth(i))));

    await press(page, 'Rozmieść automatycznie');
    await expect(footer(page)).toHaveText('Układ przeliczony.');
    const second = await Promise.all([0, 5].map((i) => centre(nodes(page).nth(i))));

    for (let k = 0; k < 2; k++) {
      expect(Math.hypot(first[k]!.x - second[k]!.x, first[k]!.y - second[k]!.y), `silnik: ${name}`)
        .toBeLessThan(10);
    }
  }
});

test('otwór leży przy środkowym łańcuszku łuku, nie za daleko od pozostałych łańcuszków, po przeliczeniu', async ({ page }) => {
  await chainOf(page, 5); 

  await pickTool(page, 'Otwór');
  await dragBetween(page, nodes(page).nth(1), nodes(page).nth(3));

  const hole = nodes(page).nth(5);

  await expect(nodes(page)).toHaveCount(6);

  const EDGE_LEN = 50; // z src/layout/geometry/edgeGeometry.ts

  for (const name of await engineSelect(page).locator('option').allTextContents()) {
    await engineSelect(page).selectOption({ label: name });
    await press(page, 'Rozmieść automatycznie');
    await expect(footer(page)).toHaveText('Układ przeliczony.');

    // otwór przy środkowym łańcuszku
    expect(await distance(hole, nodes(page).nth(2)), `silnik: ${name}`).toBeLessThan(25);
    // i nie dalej niż długość łańcuszka + tolerancja od końców łuku
    expect(await distance(hole, nodes(page).nth(1)), `silnik: ${name}`).toBeLessThan(EDGE_LEN * 1.2);
    expect(await distance(hole, nodes(page).nth(3)), `silnik: ${name}`).toBeLessThan(EDGE_LEN * 1.2);
  }
});


// Do dodania - Czas przeliczenia dużego wzoru
