import type { Page } from '@playwright/test';
import { expect, idIn, linkIn, test } from './demo';

const refund = { ride: '88213', rider: 'Jule Peters', amount: '14.20' };

async function findOnAccess(admin: Page, name: string, typed: string) {
  await admin.goto('/access');
  await admin.getByRole('searchbox', { name: /Find a person/ }).fill(typed);
  await admin
    .getByRole('navigation', { name: 'People and groups' })
    .getByRole('link', { name: new RegExp(`^${name}`) })
    .click();
  await expect(admin.getByRole('heading', { name, exact: true })).toBeVisible();
}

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
  await findOnAccess(jonas, 'Refund crew', 'crew refund');
  await jonas.getByRole('button', { name: 'Change Billing admin for Refund crew' }).click();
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

test('an admin invites a pasted list into a group and gets the message to send', async ({ demo }) => {
  const jonas = await demo.as('Jonas Weil');
  await jonas.goto('/access');
  await jonas.getByRole('button', { name: 'Invite people' }).click();
  const dialog = jonas.getByRole('dialog');
  await dialog
    .getByLabel('Names and work emails')
    .fill('Ada Moreau, ada@partner.example\nBen Ito <ben@partner.example>\nno email here');
  await expect(dialog.getByText('2 people understood, 1 line without an email')).toBeVisible();
  await dialog.getByRole('button', { name: 'Pick groups' }).click();
  await dialog.getByRole('option').filter({ hasText: 'Refund crew' }).click();
  await dialog.getByRole('button', { name: 'Invite 2 people' }).click();
  await expect(jonas.getByRole('heading', { name: '2 people can sign in now' })).toBeVisible();
  await jonas.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();
  const finder = jonas.getByRole('navigation', { name: 'People and groups' });
  await expect(finder.getByRole('link', { name: /Ada Moreau/ })).toContainText(/not signed in/i);
  await expect(finder.getByRole('link', { name: /Refund crew/ })).toContainText('6');
});

test('several people join at once, and removing one can be undone from the keyboard', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  await mira.goto('/groups');
  await mira.getByRole('searchbox').fill('omar');
  await mira
    .getByRole('main')
    .getByRole('link', { name: /Refund crew/ })
    .click();
  const start = mira.getByRole('button', { name: 'Add people' });
  await start.press('Enter');
  const search = mira.getByRole('combobox', { name: /Find by name/ });
  for (const name of ['Selin Kaya', 'Noor Haddad']) {
    await search.fill(name);
    await expect(mira.getByRole('option')).toHaveCount(1);
    await search.press('Enter');
  }
  await mira.getByRole('button', { name: 'Add 2 people' }).click();
  const notice = mira.getByRole('region', { name: 'Notifications' });
  await expect(notice).toContainText('2 people are in Refund crew');
  await mira.getByRole('button', { name: 'Remove Noor Haddad' }).press('Enter');
  await expect(notice).toContainText('Noor is out of Refund crew');
  await expect(mira.getByRole('button', { name: 'Remove Omar Nasser' })).toBeFocused();
  await notice.getByRole('button', { name: 'Undo' }).click();
  await expect(notice).toContainText('Noor is back in Refund crew');
  await expect(mira.getByRole('button', { name: 'Remove Noor Haddad' })).toBeVisible();
});

test('pausing an owner hands over their tools in the same step', async ({ demo }) => {
  const jonas = await demo.as('Jonas Weil');
  await findOnAccess(jonas, 'Selin Kaya', 'kaya selin');
  await jonas.getByRole('button', { name: 'Pause', exact: true }).click();
  const dialog = jonas.getByRole('alertdialog');
  await expect(dialog.getByText('Goes to Greta Lind')).toBeVisible();
  await dialog.getByRole('button', { name: 'Pause Selin and hand over 1 tool' }).click();
  await expect(jonas.getByRole('button', { name: 'Let Selin back in' })).toBeVisible();
  await jonas.goto('/tools/billing');
  await expect(jonas.getByText(/Greta/).first()).toBeVisible();
});

test('a wish for a tool waits until an admin answers it', async ({ demo }) => {
  const noor = await demo.as('Noor Haddad');
  await noor.goto('/tools/new');
  await noor.getByRole('textbox', { name: /What do you need/ }).fill('A map of all docks');
  await noor.getByRole('button', { name: 'Send to the admins' }).click();
  const wish = noor.getByRole('listitem').filter({ hasText: 'A map of all docks' });
  await expect(wish).toContainText('Waiting for an admin');
  const jonas = await demo.as('Jonas Weil');
  await jonas.goto('/wishes');
  await jonas.getByRole('button', { name: 'Name a tool for: A map of all docks' }).click();
  await jonas.getByRole('option').filter({ hasText: 'Dock console' }).click();
  await expect(wish).toContainText('Dock console does this');
});

test('closing the second step of a dialog puts the keyboard back where it started', async ({ demo }) => {
  const jonas = await demo.as('Jonas Weil');
  await findOnAccess(jonas, 'Noor Haddad', 'noor@');
  const start = jonas.getByRole('button', { name: 'Add to a group' });
  await start.press('Enter');
  await jonas.getByRole('option').filter({ hasText: 'Refund crew' }).click();
  await expect(jonas.getByRole('heading', { name: 'Add Noor to Refund crew?' })).toBeVisible();
  await jonas.keyboard.press('Escape');
  await expect(start).toBeFocused();
});
