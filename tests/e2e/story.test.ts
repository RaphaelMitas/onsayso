import type { Page } from '@playwright/test';
import { expect, idIn, linkIn, test } from './demo';

const refund = { ride: '88213', rider: 'Jule Peters', amount: '14.20' };

test('Claude asks, Selin opens, Mira confirms, and the record has a name on it', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  const claude = await demo.connectAgent(mira, 'Claude');
  expect(await claude.tools()).not.toContain('billing_create_refund');

  const refused = await claude.call('billing_create_refund', refund);
  expect(refused).toContain('Selin Kaya');

  const asked = await claude.call('request_access', {
    tool: 'billing',
    level: 'change',
    reason: 'Refund ride 88213, the dock never locked.',
  });
  const requestLink = linkIn(asked, 'requests');
  const decision = claude.call('wait_for', { id: idIn(requestLink) });

  const selin = await demo.as('Selin Kaya');
  await selin.getByRole('link', { name: /Requests/ }).click();
  await selin.getByRole('link', { name: /Mira Adler/ }).click();
  await expect(selin.getByRole('heading', { name: 'Mira wants to issue refunds in Billing admin' })).toBeVisible();
  await expect(selin.getByText('Written by Claude')).toBeVisible();
  await selin.getByRole('button', { name: 'Open for Mira' }).click();
  const opened = selin.getByRole('heading', { name: 'Billing admin is open for Mira' });
  await expect(opened).toBeFocused();
  expect(await decision).toMatch(/open/i);

  const paused = await claude.call('billing_create_refund', refund);
  const checkLink = linkIn(paused, 'checks');
  await mira.goto(checkLink);
  await expect(mira.getByText('88213')).toBeVisible();
  await expect(mira.getByRole('checkbox')).toHaveCount(0);
  await mira.getByRole('button', { name: 'Refund €14.20 to Jule Peters' }).click();
  for (const again of [1, 2]) {
    expect(await claude.call('wait_for', { id: idIn(checkLink) }), `read ${again}`).toContain('Refunded 14.20 euros');
  }

  await mira.goto('/activity');
  await expect(mira.getByText(/^Claude.*(Refund €14\.20 to Jule Peters|Billing admin)/).first()).toBeVisible();
});

test('one approval opens the browser too, and closing shuts both doors', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  const claude = await demo.connectAgent(mira, 'Claude');
  await claude.call('request_access', { tool: 'billing', level: 'change', reason: 'Refund ride 88213.' });
  const selin = await demo.as('Selin Kaya');
  await selin.goto('/requests');
  await selin.getByRole('link', { name: /Mira Adler/ }).click();
  await selin.getByRole('button', { name: 'Open for more people' }).click();
  await selin.getByText('Refund crew, 4 people').click();
  await expect(selin.getByText('Mira can add anyone without asking you.')).toBeVisible();
  await selin.getByRole('button', { name: 'Open for 4 people' }).click();
  await expect(selin.getByRole('heading', { name: 'Billing admin is open for Refund crew' })).toBeVisible();

  await mira.goto('/tools/billing');
  const popup = mira.context().waitForEvent('page');
  await mira.getByRole('button', { name: 'Open Billing admin in the browser' }).click();
  const billing = await popup;
  await expect(billing.getByRole('heading', { name: 'Billing admin' })).toBeVisible();
  await expect(billing.getByText('signed in as Mira Adler')).toBeVisible();
  expect(await claude.tools()).toContain('billing_create_refund');

  const jonas = await demo.as('Jonas Weil');
  await jonas.goto('/access');
  await jonas
    .getByRole('main')
    .getByRole('link', { name: /Refund crew/ })
    .click();
  await jonas.getByRole('radiogroup', { name: 'Billing admin for Refund crew' }).getByText('Closed').click();
  await jonas.getByRole('button', { name: /Review/ }).click();
  await jonas.getByRole('alertdialog').getByRole('button', { name: 'Close for 4 people' }).click();
  await expect(jonas.getByRole('region', { name: 'Notifications' })).toContainText('Billing admin updated');

  await billing.reload();
  await expect(billing.getByRole('heading', { name: 'This tool is not open for you' })).toBeVisible();
  expect(await claude.tools()).not.toContain('billing_create_refund');
  expect(await claude.call('billing_find_payment', { ride: '88213' })).toContain('Selin Kaya');
});

test('an intranet tool answers through the connector', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  const claude = await demo.connectAgent(mira, 'Claude');
  expect(await claude.call('dock_dock_status', { dock: '14' })).toMatch(/14/);
  expect(await claude.call('dock_restart_dock', { dock: '14' })).toContain('Tomasz Brandt');
});

test('declining tells Mira what to do instead', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  await mira.goto('/tools/billing');
  await mira.getByRole('button', { name: 'Request access' }).click();
  await mira.getByRole('dialog').getByRole('textbox').fill('Refund ride 88213, the dock never locked.');
  await mira.getByRole('dialog').locator('button[type=submit]').click();
  await expect(mira.getByText('Waiting for Selin')).toBeVisible();
  const selin = await demo.as('Selin Kaya');
  await selin.goto('/requests');
  await selin.getByRole('link', { name: /Mira Adler/ }).click();
  await selin.getByRole('button', { name: 'Decline' }).click();
  await selin.getByLabel('What should Mira do instead?').fill('Send refunds to me for now.');
  await selin.getByRole('button', { name: 'Decline and send' }).click();
  await expect(mira.getByText(/Send refunds to me for now/)).toBeVisible();
});

async function watchUntilDone(page: Page) {
  await page.getByRole('main').getByRole('link', { name: 'Watch an agent' }).click();
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText(/I asked Selin, who decides/)).toBeVisible();
  await page.getByRole('button', { name: 'Be Selin and decide' }).click();
  await page.getByRole('button', { name: 'Open for Mira' }).click();
  await page.getByRole('button', { name: 'Be Mira and see what the agent does' }).click();
  await page.getByRole('link', { name: 'Look at it' }).click();
  await page.getByRole('button', { name: 'Refund €14.20 to Jule Peters' }).click();
  await page.getByRole('link', { name: 'Back to the agent' }).click();
  await expect(page.getByText('Done. €14.20 is on its way back to Jule Peters.')).toBeVisible();
  await expect(page.getByText(/I asked Selin, who decides/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask again' })).toHaveCount(0);
}

test('a yes to less than the agent needs leaves a way on', async ({ demo }) => {
  const page = await demo.as('Mira Adler');
  await page.goto('/watch');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByRole('button', { name: 'Be Selin and decide' }).click();
  await page.getByText('Look up payments', { exact: true }).click();
  await page.getByRole('button', { name: 'Open for Mira' }).click();
  await page.getByRole('button', { name: 'Be Mira and see what the agent does' }).click();
  await expect(page.getByRole('button', { name: 'Ask again' })).toBeVisible();
});

test('the scripted agent carries on by itself after the yes', async ({ demo }) => {
  await watchUntilDone(await demo.as('Mira Adler'));
});

test('the record says who opened the tool, what was done and that Mira confirmed it', async ({ demo }) => {
  const page = await demo.as('Mira Adler');
  await watchUntilDone(page);
  await page.getByRole('link', { name: 'See your activity' }).click();
  const done = page.getByRole('listitem').filter({ hasText: /You confirmed at \d/ });
  await expect(done).toHaveCount(1);
  await expect(done).toContainText('Scripted agent: Refund €14.20 to Jule Peters');
  await expect(done).toContainText('Billing admin');
  await expect(page.getByText('Selin Kaya opened Billing admin for you: look up and change')).toBeVisible();
});

test('an admin invites a person, who shows as not signed in yet', async ({ demo }) => {
  const jonas = await demo.as('Jonas Weil');
  await jonas.goto('/access');
  await jonas.getByRole('button', { name: 'Invite a person' }).click();
  const dialog = jonas.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Ada Moreau');
  await dialog.getByLabel('Email').fill('ada@partner.example');
  await dialog.getByRole('button', { name: /invite/i }).click();
  await expect(dialog).toBeHidden();
  const row = jonas.getByRole('navigation', { name: 'People and groups' }).getByRole('link', { name: /Ada Moreau/ });
  await expect(row).toContainText(/not signed in/i);
});

test('closing the second step of a dialog puts the keyboard back where it started', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  await mira.goto('/groups');
  await mira
    .getByRole('main')
    .getByRole('link', { name: /Refund crew/ })
    .click();
  const start = mira.getByRole('button', { name: 'Add someone' });
  await start.press('Enter');
  await mira.getByRole('combobox', { name: 'Find a person' }).fill('Selin');
  await mira.getByRole('option').filter({ hasText: 'Selin Kaya' }).click();
  await expect(mira.getByRole('heading', { name: 'Add Selin to Refund crew?' })).toBeVisible();
  await mira.keyboard.press('Escape');
  await expect(start).toBeFocused();
});

test('an admin stops every AI app at once, everyone sees it, and one click ends it', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  const claude = await demo.connectAgent(mira, 'Claude');
  const ride = { ride: '88213' };
  expect(await claude.call('rider_find_ride', ride)).toContain('Jule Peters');
  const jonas = await demo.as('Jonas Weil');
  await jonas.getByRole('button', { name: 'Pause all AI apps' }).click();
  await jonas.getByLabel('Why?').fill('Strange refunds since this morning');
  await jonas.getByRole('dialog').getByRole('button', { name: 'Pause all AI apps' }).click();
  await expect(mira.getByText('All AI apps are paused.')).toBeVisible();
  expect(await claude.call('rider_find_ride', ride)).toContain('Strange refunds since this morning');
  await jonas.getByRole('button', { name: 'Let them work again' }).click();
  await expect(mira.getByText('All AI apps are paused.')).toBeHidden();
  expect(await claude.call('rider_find_ride', ride)).toContain('Jule Peters');
});

test('a search in a tool needs the second person, and Mira sees who looked', async ({ demo }) => {
  const jonas = await demo.as('Jonas Weil');
  await jonas.goto('/settings');
  await jonas.getByRole('button', { name: 'Name a person' }).click();
  await jonas.getByRole('combobox', { name: 'Find a person' }).fill('Noor');
  await jonas.getByRole('option').filter({ hasText: 'Noor Haddad' }).click();
  await jonas.getByRole('button', { name: 'Name Noor Haddad' }).click();
  await jonas.goto('/tools/rider?tab=history');
  await jonas.getByRole('button', { name: 'Look into it' }).click();
  await jonas.getByLabel('What to look for').fill('88213');
  await jonas.getByLabel('Why do you need to know?').fill('The rider complained');
  await jonas.getByRole('button', { name: 'Ask Noor Haddad' }).click();
  await expect(jonas.getByText('Waiting for Noor Haddad.')).toBeVisible();
  const noor = await demo.as('Noor Haddad');
  await noor.getByRole('link', { name: 'See what it is about' }).click();
  await noor.getByRole('button', { name: 'Agree', exact: true }).click();
  await jonas.getByRole('button', { name: 'Open it now' }).click();
  await expect(jonas.getByText('For Mira Adler')).toBeVisible();
  const mira = await demo.as('Mira Adler');
  await mira.goto('/activity');
  await expect(mira.getByText(/Jonas Weil looked into Rider accounts/)).toBeVisible();
  await expect(mira.getByText(/The rider complained.*Noor Haddad agreed to it/)).toBeVisible();
});
