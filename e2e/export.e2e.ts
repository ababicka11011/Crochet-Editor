import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const canvas = (page: Page) => page.locator('main svg');
const addAt = (page: Page, x: number, y: number) => canvas(page).click({ position: { x, y } });
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

/** Klika przycisk eksportu, zapisuje pobrany plik i zwraca jego nazwę i zawartość. */
async function exportFile(page: Page, button: string) {
  await press(page, 'Eksport');
  const [download] = await Promise.all([page.waitForEvent('download'), press(page, button)]);
  const file = join(await mkdtemp(join(tmpdir(), 'crochet-')), download.suggestedFilename());
  await download.saveAs(file);
  return { name: download.suggestedFilename(), bytes: await readFile(file) };
}

const pngSize = (b: Buffer) => ({ width: b.readUInt32BE(16), height: b.readUInt32BE(20) });

test.beforeEach(async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
  await addAt(page, 150, 150);
  await addAt(page, 300, 150);
});

test('eksport PNG daje poprawny plik PNG', async ({ page }) => {
  const { name, bytes } = await exportFile(page, 'Eksportuj PNG');
  expect(name).toBe('graf.png');
  expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  expect(pngSize(bytes).width).toBeGreaterThan(0);
  await expect(page.locator('footer')).toHaveText('Wyeksportowano PNG.');
});

test('eksport JPG daje poprawny plik JPEG', async ({ page }) => {
  const { name, bytes } = await exportFile(page, 'Eksportuj JPG');
  expect(name).toBe('graf.jpg');
  expect([...bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
});

test('eksport PDF daje poprawny plik PDF', async ({ page }) => {
  const { name, bytes } = await exportFile(page, 'Eksportuj PDF');
  expect(name).toBe('graf.pdf');
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect(bytes.subarray(-32).toString('latin1')).toContain('%%EOF');
});

test('eksport pustego wzoru kończy się komunikatem, bez pobierania pliku', async ({ page }) => {
  await press(page, 'Nowy');
  let downloaded = false;
  page.on('download', () => { downloaded = true; });
  await press(page, 'Eksport');
  await press(page, 'Eksportuj PNG');
  await expect(page.locator('footer')).toContainText('Wzór jest pusty');
  expect(downloaded).toBe(false);
});

test('rozmiar PNG nie zależy od przybliżenia widoku', async ({ page }) => {
  const before = pngSize((await exportFile(page, 'Eksportuj PNG')).bytes);
  await page.getByRole('button', { name: 'Przybliż' }).click();
  const after = pngSize((await exportFile(page, 'Eksportuj PNG')).bytes);
  expect(after).toEqual(before);
});

test('menu "Eksport" zamyka się po Escape i po kliknięciu poza nim', async ({ page }) => {
  const item = page.getByRole('button', { name: 'Eksportuj PNG', exact: true });
  await expect(item).toHaveCount(0);
  await press(page, 'Eksport');
  await expect(item).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(item).toHaveCount(0);
  await press(page, 'Eksport');
  await page.locator('footer').click();
  await expect(item).toHaveCount(0);
});
