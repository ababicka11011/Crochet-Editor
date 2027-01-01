import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

const canvas = (page: Page) => page.locator('main svg');
const nodes = (page: Page) => canvas(page).locator('g:has(> title)');
const addAt = (page: Page, x: number, y: number) => canvas(page).click({ position: { x, y } });

async function centre(l: Locator) {
  const b = await l.boundingBox();
  if (!b) throw new Error('Element nie jest widoczny');
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

async function openDialog(page: Page) {
  await page.getByRole('button', { name: 'Geometria oczek…', exact: true }).click();
  return page.getByRole('dialog');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('okno geometrii zmienia wymiary, zamyka się i zmiany przetrwają odświeżenie strony', async ({ page }) => {
  let dialog = await openDialog(page);
  await dialog.getByLabel('Typ oczka').selectOption('dc');
  await dialog.getByLabel('Wysokość').fill('3');
  await dialog.getByRole('button', { name: 'Zastosuj' }).click();
  await expect(dialog).toHaveCount(0);

  await page.reload();
  dialog = await openDialog(page);
  await dialog.getByLabel('Typ oczka').selectOption('dc');
  await expect(dialog.getByLabel('Wysokość')).toHaveValue('3');
});

test('niepoprawna wartość pokazuje błąd i zostawia okno otwarte', async ({ page }) => {
  const dialog = await openDialog(page);
  await dialog.getByLabel('Wysokość').fill('0');
  await dialog.getByRole('button', { name: 'Zastosuj' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog).toBeVisible();
});

test('zmieniona wysokość słupka wpływa na położenie nowego oczka', async ({ page }) => {
  for (const x of [150, 300]) await addAt(page, x, 300);
  const dialog = await openDialog(page);
  await dialog.getByLabel('Typ oczka').selectOption('dc');
  await dialog.getByLabel('Wysokość').fill('4');
  await dialog.getByRole('button', { name: 'Zastosuj' }).click();

  await page.getByText('Słupek', { exact: true }).click();
  await nodes(page).nth(0).dblclick(); // słupek wbity w pierwszy łańcuszek
  await expect(nodes(page)).toHaveCount(3);

  const parent = await centre(nodes(page).nth(0));
  const dc = await centre(nodes(page).nth(2));
  // wysokość 4 szerokości łańcuszka × 50 px (przybliżenie 100%)
  expect(Math.hypot(dc.x - parent.x, dc.y - parent.y)).toBeCloseTo(200, -1);
});