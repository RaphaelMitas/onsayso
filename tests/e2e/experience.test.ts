import { expect, test } from './demo';

test('the start page plays one refund to the end and can play it again', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('img', { name: /Billing is locked for Mira/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /€14\.20 refunded/ })).toBeVisible();
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(page.getByRole('img', { name: /is waiting for Selin/ })).toBeVisible();
  await page.getByRole('button', { name: 'Skip to the end' }).click();
  await expect(page.getByRole('img', { name: /€14\.20 refunded/ })).toBeVisible();
});

test('the search finds a tool by what it is for, and asks for it with the keyboard alone', async ({ demo }) => {
  const noor = await demo.as('Noor Haddad');
  await noor.keyboard.press('ControlOrMeta+k');
  await expect(noor.getByRole('combobox')).toBeFocused();
  await noor.keyboard.type('money back');
  await expect(noor.getByRole('option', { name: /^Billing admin/ })).toBeVisible();
  await expect(noor.getByRole('option', { name: /Choose who can use/ })).toHaveCount(0);
  await noor.keyboard.press('ArrowDown');
  await noor.keyboard.press('Enter');
  await expect(noor.getByRole('heading', { name: 'Ask for Billing admin' })).toBeVisible();
  await expect(noor.getByRole('textbox', { name: 'What do you need it for?' })).toBeFocused();
});

test('a new page is named and focused by its real title, never a placeholder', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  await mira.getByRole('link', { name: 'Groups' }).click();
  await mira
    .getByRole('main')
    .getByRole('link', { name: /Dock help/ })
    .click();
  await expect(mira.getByRole('heading', { name: 'Dock help' })).toBeFocused();
  await expect(mira).toHaveTitle(/^Dock help/);
});

test('Enter and Enter again adds a person, and removing starts on Cancel', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  await mira.goto('/groups');
  await mira
    .getByRole('main')
    .getByRole('link', { name: /Dock help/ })
    .click();
  await mira.getByRole('button', { name: 'Add someone' }).press('Enter');
  await mira.keyboard.type('Noor');
  await expect(mira.getByRole('option')).toHaveCount(1);
  await mira.keyboard.press('Enter');
  const add = mira.getByRole('button', { name: 'Add Noor' });
  await expect(add).toBeFocused();
  await expect(add).toBeEnabled();
  await mira.keyboard.press('Enter');
  await expect(mira.getByRole('dialog')).toHaveCount(0);
  await expect(mira.getByRole('main').getByRole('listitem').filter({ hasText: 'Noor Haddad' })).toHaveCount(1);
  await mira.getByRole('button', { name: 'Remove Noor Haddad' }).press('Enter');
  await expect(mira.getByRole('button', { name: 'Cancel' })).toBeFocused();
});

test('what waits for the owner comes first, as a sentence with one button', async ({ demo }) => {
  const selin = await demo.as('Selin Kaya');
  await expect(selin.getByText('Lena wants to issue refunds in Billing admin', { exact: true })).toBeVisible();
  await selin.getByRole('link', { name: /^Decide/ }).click();
  await expect(selin.getByRole('heading', { name: /Lena wants to issue refunds/ })).toBeFocused();
});

test('connecting offers only what works here and notices the first message', async ({ demo }) => {
  const noor = await demo.as('Noor Haddad');
  await noor.goto('/connect');
  await noor.getByText('ChatGPT').click();
  await expect(noor.getByText(/can’t reach this address/)).toBeVisible();
  await expect(noor.getByText('terminal.')).toHaveCount(0);
  await demo.connectAgent(noor, 'Helper');
  await expect(noor.getByRole('status').filter({ hasText: 'Helper is connected, last used just now.' })).toBeVisible();
});

test('the watch page says when there is nothing to ask', async ({ demo }) => {
  const selin = await demo.as('Selin Kaya');
  await selin.goto('/watch');
  await expect(selin.getByText('Billing admin is already open for Selin')).toBeVisible();
  await expect(selin.getByRole('button', { name: 'Send' })).toHaveCount(0);
  await expect(selin.getByRole('main').getByRole('button', { name: 'Start the demo over' })).toBeVisible();
});
