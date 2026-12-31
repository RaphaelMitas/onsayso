import { readFile } from 'node:fs/promises';
import { expect, linkIn, test } from './demo';

const pasted = [
  'Ersatzteile 2026',
  'Teil\tPreis\tMenge\tGültig ab\tIBAN',
  'Bremsbelag\t14,90\t40\t01.01.2026\tDE89 3704 0044 0532 0130 00',
  'Klingel\t3,10\t12\t31.12.2026\tDE89 3704 0044 0532 0130 00',
].join('\n');

test('paste a table, fix a cell, say yes to an AI app, and nobody else sees more than the name', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  await mira.getByRole('link', { name: 'Add a tool' }).click();
  await mira.getByRole('textbox', { name: 'Paste your cells here' }).fill(pasted);
  await expect(mira.getByText('IBAN looks like bank or tax details')).toBeVisible();
  await expect(mira.getByRole('combobox', { name: 'Where the headings are' })).toContainText('Row 2: Teil, Preis');
  await expect(mira.getByRole('textbox', { name: 'What is it called?' })).toHaveValue('Ersatzteile 2026');
  await mira.getByRole('textbox', { name: /What is it for/ }).fill('Preise für unsere Räder');
  await mira.getByRole('button', { name: 'Add Ersatzteile 2026' }).click();

  const table = mira.getByRole('region', { name: 'Ersatzteile 2026' });
  await expect(table.getByRole('columnheader')).toHaveText(['Teil', 'Preis', 'Menge', 'Gültig ab']);
  await table.getByRole('button', { name: 'Change Menge of Klingel' }).click();
  const amount = mira.getByRole('dialog').getByRole('textbox', { name: 'Menge' });
  await expect(amount).toBeFocused();
  await amount.fill('11');
  await mira.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(table.getByRole('row', { name: /Klingel/ })).toContainText('was 12');

  const downloading = mira.waitForEvent('download');
  await mira.getByRole('button', { name: 'Download' }).click();
  const file = await (await downloading).path();
  await mira.getByRole('button', { name: 'Paste a newer version' }).click();
  await mira.locator('input[type=file]').setInputFiles({
    name: 'ersatzteile2026.csv',
    mimeType: 'text/csv',
    buffer: await readFile(file),
  });
  await expect(mira.getByText('Nothing. The table already says this.')).toBeVisible();
  await expect(mira.getByText('changed 1 time here')).toBeVisible();
  await mira.getByRole('button', { name: 'Cancel' }).click();
  const address = mira.url();

  const claude = await demo.connectAgent(mira, 'Claude');
  const change = { row: 'Bremsbelag', column: 'Preis', old_value: '14,90', new_value: '15,90' };
  await mira.goto(linkIn(await claude.call('ersatzteile2026_change_cell', change), 'checks'));
  await expect(mira.getByRole('heading', { name: 'Change Preis of Bremsbelag from 14,90 to 15,90' })).toBeVisible();
  await mira.getByRole('button', { name: /^Yes, change Preis/ }).click();
  await mira.getByRole('link', { name: 'See it in Ersatzteile 2026' }).click();
  await expect(mira).toHaveURL(address);
  await expect(table.getByRole('row', { name: /Bremsbelag/ })).toContainText('was 14,90');

  const noor = await demo.as('Noor Haddad');
  await expect(noor.getByRole('link', { name: 'Ersatzteile 2026' })).toHaveCount(0);
  await noor.getByRole('button', { name: 'Search' }).click();
  await noor.getByRole('combobox', { name: /Search tools/ }).fill('räder');
  await noor.getByRole('option', { name: /^Ersatzteile 2026/ }).click();
  await expect(noor.getByText('Mira says it is for: “Preise für unsere Räder.”')).toBeVisible();
  await expect(noor.getByRole('button', { name: 'Request access' })).toBeVisible();
  await expect(noor.getByText('Menge')).toHaveCount(0);
});

test('an Excel file is not read, and the page says what to do instead', async ({ demo }) => {
  const tomasz = await demo.as('Tomasz Brandt');
  await tomasz.goto('/tools/new?table');
  await tomasz.locator('input[type=file]').setInputFiles({
    name: 'teile.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from('PK'),
  });
  await expect(tomasz.getByText('This file can’t be read here. Copy its cells instead.')).toBeVisible();
  await expect(tomasz.getByText('Open it in Excel or Google Sheets, select all, copy')).toBeVisible();
});
