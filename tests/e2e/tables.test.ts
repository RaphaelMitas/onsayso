import { expect, test } from './demo';

const pasted = [
  'Van parts 2026',
  'Part\tPrice\tIn stock\tIBAN',
  'Brake pad\t14.90\t40\tDE89 3704 0044 0532 0130 00',
  'Bell\t3.10\t12\tDE89 3704 0044 0532 0130 00',
].join('\n');

test('paste a table, fix a cell, say yes to an AI app, and nobody else sees more than the name', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  await mira.getByRole('link', { name: 'Add a tool' }).click();
  await mira.getByRole('textbox', { name: 'Paste your cells here' }).fill(pasted);
  await expect(mira.getByText('IBAN looks like bank or tax details')).toBeVisible();
  await expect(mira.getByRole('combobox', { name: 'Where the headings are' })).toContainText('Row 2: Part, Price');
  await expect(mira.getByRole('textbox', { name: 'What is it called?' })).toHaveValue('Van parts 2026');
  await mira.getByRole('textbox', { name: /What is it for/ }).fill('Prices of our spare parts');
  await mira.getByRole('button', { name: 'Add Van parts 2026' }).click();

  const table = mira.getByRole('region', { name: 'Van parts 2026' });
  await expect(table.getByRole('columnheader')).toHaveText(['Part', 'Price', 'In stock']);
  await table.getByRole('button', { name: 'Change In stock of Bell' }).click();
  const stock = mira.getByRole('dialog').getByRole('textbox', { name: 'In stock' });
  await expect(stock).toBeFocused();
  await stock.fill('11');
  await mira.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(table.getByRole('row', { name: /Bell/ })).toContainText('was 12');

  await mira.getByRole('button', { name: 'See an AI app change a cell' }).click();
  await expect(mira.getByRole('heading', { name: 'Change Price of Brake pad from 14.90 to 15.90' })).toBeVisible();
  await mira.getByRole('button', { name: /^Yes, change Price/ }).click();
  await mira.getByRole('link', { name: 'See it in Van parts 2026' }).click();
  await expect(table.getByRole('row', { name: /Brake pad/ })).toContainText('was 14.90');

  const noor = await demo.as('Noor Haddad');
  await expect(noor.getByRole('link', { name: 'Van parts 2026' })).toHaveCount(0);
  await noor.getByRole('button', { name: 'Search' }).click();
  await noor.getByRole('combobox', { name: /Search tools/ }).fill('spare parts');
  await noor.getByRole('option', { name: /^Van parts 2026/ }).click();
  await expect(noor.getByText('Mira says it is for: “Prices of our spare parts.”')).toBeVisible();
  await expect(noor.getByRole('button', { name: 'Request access' })).toBeVisible();
  await expect(noor.getByText('In stock')).toHaveCount(0);
});

test('an Excel file is read in the browser', async ({ demo }) => {
  const tomasz = await demo.as('Tomasz Brandt');
  await tomasz.goto('/tools/new?table');
  await tomasz.locator('input[type=file]').setInputFiles('tests/files/van-parts.xlsx');
  await expect(tomasz.getByRole('region', { name: 'What you pasted' }).getByRole('row')).toHaveCount(3);
  await expect(tomasz.getByRole('button', { name: 'Add Van parts 2026' })).toBeEnabled();
});
