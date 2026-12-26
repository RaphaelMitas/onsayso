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
  expect(await claude.call('wait_for', { id: idIn(requestLink) })).toContain(requestLink);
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
  await selin.getByRole('button', { name: 'Change', exact: true }).click();
  await selin.getByRole('button', { name: 'Open for more people' }).click();
  await selin.getByText('Dock help, 4 people').click();
  await expect(selin.getByText('Mira can add anyone without asking you.')).toBeVisible();
  await selin.getByRole('button', { name: 'Open for 4 people' }).click();
  await expect(selin.getByRole('heading', { name: 'Billing admin is open for Dock help' })).toBeVisible();

  await mira.goto('/tools/billing');
  const popup = mira.context().waitForEvent('page');
  await mira.getByRole('button', { name: 'Open Billing admin in the browser' }).click();
  const billing = await popup;
  await expect(billing.getByRole('heading', { name: 'Billing admin' })).toBeVisible();
  await expect(billing.getByText('signed in as Mira Adler')).toBeVisible();
  expect(await claude.tools()).toContain('billing_create_refund');

  const jonas = await demo.as('Jonas Weil');
  await findOnAccess(jonas, 'Dock help', 'help dock');
  await jonas.getByRole('button', { name: 'Change Billing admin for Dock help' }).click();
  await jonas.getByRole('radiogroup', { name: 'Billing admin for Dock help' }).getByText('Closed').click();
  await jonas.getByRole('button', { name: /Review/ }).click();
  await jonas.getByRole('alertdialog').getByRole('button', { name: 'Close for 4 people' }).click();
  await expect(jonas.getByRole('region', { name: 'Notifications' })).toContainText('Billing admin updated');

  await billing.reload();
  await expect(billing.getByRole('heading', { name: 'This tool is not open for you' })).toBeVisible();
  expect(await claude.tools()).not.toContain('billing_create_refund');
  expect(await claude.call('billing_find_payment', { ride: '88213' })).toContain('Selin Kaya');
});

test('several changes wait in one place, with their exact values and one yes for all', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  const claude = await demo.connectAgent(mira, 'Claude');
  const why = 'Jule wrote in about it.';
  const first = await claude.call('rider_edit_rider_email', { rider: 'Jule Peters', email: 'jule@new.example', why });
  const second = await claude.call('rider_edit_rider_email', { rider: 'Amir Sadeghi', email: 'amir@new.example' });
  expect(second).toMatch(/2 changes need your OK: http:\S+\/checks$/m);
  await expect(mira.getByRole('link', { name: /For your OK.*2/ })).toBeVisible();
  await expect(mira).toHaveTitle(/^\(2\) /);
  await mira.getByRole('link', { name: /For your OK/ }).click();
  await expect(mira.getByText('jule@new.example', { exact: true })).toBeVisible();
  await expect(mira.getByText('amir@new.example', { exact: true })).toBeVisible();
  await expect(mira.getByText(`Claude says: “${why}”`)).toBeVisible();
  await claude.call('rider_edit_rider_email', { rider: 'Jule Peters', email: 'late@new.example' });
  await expect(mira.getByRole('button', { name: 'Show it' })).toBeVisible();
  await mira.getByRole('button', { name: 'Yes to all 2' }).click();
  await expect(mira.getByText('You said yes to 2.')).toBeFocused();
  expect(await claude.call('wait_for', { id: idIn(linkIn(first, 'checks')) })).toContain('is now jule@new.example');
  await expect(mira).toHaveTitle(/^\(1\) /);
  await mira.getByRole('button', { name: 'Show it' }).click();
  await mira.getByRole('button', { name: /^Don’t: .*late@new\.example/ }).click();
  await expect(mira.getByText('Nothing happened. Claude knows that you said no.')).toBeVisible();
  await expect(mira.getByText('You said yes to 2.')).toHaveCount(0);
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
  await mira.getByRole('dialog').getByText('Look up and change', { exact: true }).click();
  await mira.getByRole('dialog').locator('button[type=submit]').click();
  await expect(mira.getByRole('img', { name: /You asked for Billing admin and are waiting for Selin/ })).toBeVisible();
  const selin = await demo.as('Selin Kaya');
  await selin.goto('/requests');
  await selin.getByRole('link', { name: /Mira Adler/ }).click();
  await selin.getByRole('button', { name: 'Decline' }).click();
  await selin.getByLabel('What should Mira do instead?').fill('Send refunds to me for now.');
  await selin.getByRole('button', { name: 'Decline and send' }).click();
  await expect(mira.getByText('Selin did not open Billing admin')).toBeVisible();
  await expect(mira.getByText(/Selin declined.*Send refunds to me for now/)).toBeVisible();
  await expect(mira.getByRole('img', { name: /is broken for you: Selin declined/ })).toBeVisible();
  await expect(mira.getByRole('dialog')).toHaveCount(0);
});

async function watchUntilDone(page: Page) {
  await page.getByRole('main').getByRole('link', { name: 'Watch it happen' }).click();
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText(/I asked Selin, who decides/)).toBeVisible();
  await page.getByRole('button', { name: 'Be Selin and decide' }).click();
  await page.getByText('From now on').click();
  await page.getByRole('button', { name: 'Open for Mira' }).click();
  await page.getByRole('button', { name: 'Be Mira and see what happens' }).click();
  await page.getByRole('link', { name: 'Look at it' }).click();
  await page.getByRole('button', { name: 'Refund €14.20 to Jule Peters' }).click();
  await page.getByRole('link', { name: 'Back to the story' }).click();
  await expect(page.getByText('Done. €14.20 is on its way back to Jule Peters.')).toBeVisible();
  await expect(page.getByText(/I asked Selin, who decides/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask again' })).toHaveCount(0);
}

test('a yes to less than the agent needs leaves a way on', async ({ demo }) => {
  const page = await demo.as('Mira Adler');
  await page.goto('/watch');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByRole('button', { name: 'Be Selin and decide' }).click();
  await page.getByText('From now on').click();
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  await page.getByText('Look up payments', { exact: true }).click();
  await page.getByRole('button', { name: 'Open for Mira' }).click();
  await page.getByRole('button', { name: 'Be Mira and see what happens' }).click();
  await expect(page.getByRole('button', { name: 'Ask again' })).toBeVisible();
});

test('the story goes on after a yes for once, also when nobody was looking', async ({ demo }) => {
  const noor = await demo.as('Noor Haddad');
  await noor.goto('/watch');
  await noor.getByRole('button', { name: 'Send' }).click();
  await expect(noor.getByText(/I asked Selin, who decides/)).toBeVisible();
  await noor.goto('about:blank');
  const selin = await demo.as('Selin Kaya');
  await selin.getByRole('link', { name: /^Decide: Noor/ }).click();
  await selin.getByRole('button', { name: 'Allow this once' }).click();
  await expect(selin.getByRole('heading', { name: 'You allowed this once for Noor' })).toBeVisible();
  await noor.goto('/watch');
  await noor.getByRole('link', { name: 'Look at it' }).click();
  await noor.getByRole('button', { name: /refund €14\.20 to Jule Peters/i }).click();
  await noor.getByRole('link', { name: 'Back to the story' }).click();
  await expect(noor.getByText('Done. €14.20 is on its way back to Jule Peters.')).toBeVisible();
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
  await expect(done).toContainText('Demo assistant: Refund €14.20 to Jule Peters');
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
  await dialog.getByRole('option').filter({ hasText: 'Dock help' }).click();
  await dialog.getByRole('button', { name: 'Invite 2 people' }).click();
  await expect(jonas.getByRole('heading', { name: '2 people can sign in now' })).toBeVisible();
  await jonas.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();
  const finder = jonas.getByRole('navigation', { name: 'People and groups' });
  await expect(finder.getByRole('link', { name: /Ada Moreau/ })).toContainText(/not signed in/i);
  await expect(finder.getByRole('link', { name: /Dock help/ })).toContainText('6');
});

test('several people join at once, and removing one can be undone from the keyboard', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  await mira.goto('/groups');
  await mira.getByRole('searchbox').fill('omar');
  await mira
    .getByRole('main')
    .getByRole('link', { name: /Dock help/ })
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
  await expect(notice).toContainText('2 people are in Dock help');
  await mira.getByRole('button', { name: 'Remove Noor Haddad' }).press('Enter');
  await expect(notice).toContainText('Noor is out of Dock help');
  await expect(mira.getByRole('button', { name: 'Remove Omar Nasser' })).toBeFocused();
  await notice.getByRole('button', { name: 'Undo' }).click();
  await expect(notice).toContainText('Noor is back in Dock help');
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
  await noor.getByRole('link', { name: 'Groups' }).click();
  const news = noor.getByRole('status').filter({ hasText: 'Jonas says Dock console does what you asked for' });
  await news.getByRole('link', { name: 'See it' }).click();
  await expect(noor.getByRole('heading', { name: 'Dock console', level: 1 })).toBeVisible();
  await expect(news).toHaveCount(0);
});

test('closing the second step of a dialog puts the keyboard back where it started', async ({ demo }) => {
  const jonas = await demo.as('Jonas Weil');
  await findOnAccess(jonas, 'Noor Haddad', 'noor@');
  const start = jonas.getByRole('button', { name: 'Add to a group' });
  await start.press('Enter');
  await jonas.getByRole('option').filter({ hasText: 'Dock help' }).click();
  await expect(jonas.getByRole('heading', { name: 'Add Noor to Dock help?' })).toBeVisible();
  await jonas.keyboard.press('Escape');
  await expect(start).toBeFocused();
});

for (const size of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test(`at ${size.width} a clear request takes two taps and no scrolling`, async ({ demo }) => {
    const selin = await demo.as('Selin Kaya');
    await selin.setViewportSize(size);
    await expect(selin.getByText('Refund €4.80 to Amir Sadeghi')).toBeVisible();
    await selin.getByRole('link', { name: /^Decide/ }).click();
    await expect(selin.getByRole('list', { name: 'Good to know' })).toBeInViewport({ ratio: 1 });
    await expect(selin.getByRole('button', { name: 'Allow this once' })).toBeInViewport({ ratio: 1 });
    await selin.getByRole('button', { name: 'Allow this once' }).click();
    await selin.getByRole('button', { name: 'Undo' }).click();
    await expect(selin.getByRole('button', { name: 'Allow this once' })).toBeVisible();
  });
}

test('several are declined with one note and one undo, and a closed access is not called open', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  const claude = await demo.connectAgent(mira, 'Claude');
  const tried = { tool: 'billing', level: 'change', action: 'billing_create_refund', input: refund };
  await claude.call('request_access', { ...tried, reason: 'Refund ride 88213.' });
  const selin = await demo.as('Selin Kaya');
  await selin.goto('/requests');
  await selin.getByRole('checkbox', { name: 'Choose the request of Mira Adler' }).click();
  await selin.getByRole('checkbox', { name: 'Choose the request of Lena Okafor' }).click();
  await expect(selin.getByRole('button', { name: 'Only this once' })).toBeVisible();
  await selin.getByRole('button', { name: 'Decline all' }).click();
  await selin.getByLabel('What should they do instead?').fill('Ask Greta.');
  await selin.getByRole('button', { name: 'Decline and send' }).click();
  await expect(selin.getByText('Nobody is waiting for you.')).toBeVisible();
  await expect(selin.getByRole('heading', { name: 'Requests' })).toBeFocused();
  const notice = selin.getByRole('region', { name: 'Notifications' });
  await notice.getByRole('button', { name: 'Undo' }).click();
  await expect(notice).toHaveText('2 requests wait again');
  await selin.getByRole('link', { name: /Mira Adler/ }).click();
  await selin.getByText('From now on').click();
  await selin.getByRole('button', { name: 'Open for Mira' }).click();
  await selin.getByRole('button', { name: 'Close for Mira' }).click();
  await selin.getByRole('alertdialog').getByRole('button', { name: 'Close for Mira' }).click();
  await expect(selin.getByRole('heading', { name: 'Billing admin was opened for Mira, closed since' })).toBeVisible();
});

test('a request that grows is read again, and one action can be allowed once', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  const claude = await demo.connectAgent(mira, 'Claude');
  const asking = { tool: 'billing', level: 'look', reason: 'Check ride 88213.' };
  const requestLink = linkIn(await claude.call('request_access', asking), 'requests');
  const selin = await demo.as('Selin Kaya');
  await selin.goto(requestLink);
  await expect(selin.getByRole('button', { name: 'Open for Mira' })).toBeVisible();
  const tried = { action: 'billing_create_refund', input: refund, reason: 'Refund ride 88213.' };
  await claude.call('request_access', { ...asking, ...tried });
  await expect(selin.getByText('Mira now also wants to issue refunds.')).toBeVisible();
  await expect(selin.getByRole('button', { name: 'Open for Mira' })).toHaveCount(0);
  await selin.getByRole('button', { name: 'Read it and decide' }).click();
  await selin.getByRole('button', { name: 'Allow this once' }).click();
  await expect(selin.getByRole('heading', { name: 'You allowed this once for Mira' })).toBeVisible();

  await expect(mira.getByText('Selin said yes, once, in Billing admin')).toBeVisible();
  const run = async (input: Record<string, unknown>) =>
    await claude.call('run_action', { action: 'billing_create_refund', input });
  expect(await run({ ...refund, amount: '142.00' })).toContain('is locked');
  await mira.goto(linkIn(await run(refund), 'checks'));
  await mira.getByRole('button', { name: 'Refund €14.20 to Jule Peters' }).click();
  await expect(mira.getByRole('img', { name: /^Claude finished the job/ })).toBeVisible();
  await expect(selin.getByText('It was used: Refund €14.20 to Jule Peters.')).toBeVisible();
  expect(await run(refund)).toContain('is locked');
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
