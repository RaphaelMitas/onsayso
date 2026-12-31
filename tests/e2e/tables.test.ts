import type { Page } from '@playwright/test';
import { expect, linkIn, test } from './demo';

const pasted = [
  'Ersatzteile 2026',
  'Teil\tPreis\tMenge\tGültig ab\tIBAN',
  'Bremsbelag\t14,90\t40\t01.01.2026\tDE89 3704 0044 0532 0130 00',
  'Klingel\t3,10\t12\t31.12.2026\tDE89 3704 0044 0532 0130 00',
  'Reifen 28"\t"19,80\nab 10: 17,50"\t64\t01.02.2026\tDE89 3704 0044 0532 0130 00',
  '',
].join('\r\n');

async function paste(page: Page, text?: string) {
  const box = page.getByRole('textbox', { name: 'Paste your cells here' });
  if (text) await page.evaluate((copied) => navigator.clipboard.writeText(copied), text);
  await box.focus();
  await page.keyboard.press('ControlOrMeta+V');
}

test('paste a table, fix a cell, say yes to an AI app, and nobody else sees more than the name', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  await mira.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await mira.getByRole('link', { name: 'Add a tool' }).click();
  await paste(mira, 'Teil');
  await expect(mira.getByText('Copy the headings and at least one row below them.')).toBeVisible();
  await paste(mira, pasted);
  await expect(mira.getByRole('button', { name: 'Put IBAN back' })).toBeVisible();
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
  await expect(table.getByRole('row', { name: /Klingel/ })).toContainText('11');

  await mira.getByRole('button', { name: 'Copy all' }).click();
  await expect(mira.getByRole('button', { name: 'Copied' })).toBeVisible();
  await mira.getByRole('button', { name: 'Paste a newer version' }).click();
  await paste(mira);
  await expect(mira.getByText('Nothing. The table already says this.')).toBeVisible();
  await expect(mira.getByText('changed 1 time here')).toBeVisible();
  await mira.getByRole('button', { name: 'Cancel' }).click();
  const address = mira.url();

  const claude = await demo.connectAgent(mira, 'Claude');
  const change = { row: 'Bremsbelag', column: 'Preis', old_value: '14,90', new_value: '15,90' };
  await mira.goto(linkIn(await claude.call('ersatzteile2026_change_cell', change), 'checks'));
  await expect(mira.getByRole('heading', { name: 'Change Preis of Bremsbelag from 14,90 to 15,90' })).toBeVisible();
  await mira.getByRole('button', { name: /^Yes, change Preis/ }).click();
  await expect(mira.getByText('It worked. Claude has the result.')).toBeVisible();
  await mira.goto(address);
  await expect(table.getByRole('row', { name: /Bremsbelag/ })).toContainText('15,90');

  const noor = await demo.as('Noor Haddad');
  await expect(noor.getByRole('link', { name: 'Ersatzteile 2026' })).toHaveCount(0);
  await noor.getByRole('button', { name: 'Search' }).click();
  await noor.getByRole('combobox', { name: /Search tools/ }).fill('räder');
  await noor.getByRole('option', { name: /^Ersatzteile 2026/ }).click();
  await expect(noor.getByText('Mira says it is for: “Preise für unsere Räder.”')).toBeVisible();
  await expect(noor.getByRole('button', { name: 'Request access' })).toBeVisible();
  await expect(noor.getByText('Menge')).toHaveCount(0);

  await mira.goto(`${address}?tab=settings`);
  await mira.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(mira.getByText('Its headings and rows are deleted for good, also for you.')).toBeVisible();
  await mira.getByRole('button', { name: 'Remove it' }).click();
  await expect(mira.getByRole('region', { name: 'Notifications' })).toContainText('Ersatzteile 2026 is removed');
  await expect(mira.getByRole('link', { name: 'Ersatzteile 2026' })).toHaveCount(0);
  await expect(noor.getByText('This tool isn’t here')).toBeVisible();
});
