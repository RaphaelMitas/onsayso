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
  const asking = noor.getByRole('dialog', { name: 'Ask for Billing admin' });
  await expect(asking.getByRole('textbox', { name: 'What do you need it for?' })).toBeFocused();
  await noor.keyboard.press('Escape');
  await expect(asking).toHaveCount(0);
  await noor.keyboard.press('ControlOrMeta+k');
  await noor.keyboard.type('ask for billing');
  await expect(noor.getByRole('option').first()).toContainText('Ask for Billing admin');
  await noor.keyboard.press('Enter');
  await expect(asking).toBeVisible();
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

test('the keyboard alone adds a person, and disconnecting an app starts on Cancel', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  await mira.goto('/groups');
  await mira
    .getByRole('main')
    .getByRole('link', { name: /Dock help/ })
    .click();
  await mira.getByRole('button', { name: 'Add people' }).press('Enter');
  await mira.keyboard.type('Noor');
  await expect(mira.getByRole('option')).toHaveCount(1);
  await mira.keyboard.press('Enter');
  await mira.getByRole('button', { name: 'Add Noor' }).press('Enter');
  await expect(mira.getByRole('dialog')).toHaveCount(0);
  await expect(mira.getByRole('main').getByRole('listitem').filter({ hasText: 'Noor Haddad' })).toHaveCount(1);
  await mira.goto('/connect');
  await mira.getByRole('button', { name: 'Disconnect Claude' }).press('Enter');
  await expect(mira.getByRole('button', { name: 'Cancel' })).toBeFocused();
});

test('what waits for the owner comes first, as a sentence with one button', async ({ demo }) => {
  const selin = await demo.as('Selin Kaya');
  await expect(selin.getByText('Lena wants to issue refunds in Billing admin', { exact: true })).toBeVisible();
  await selin.getByRole('link', { name: /^Decide/ }).click();
  await expect(selin.getByRole('heading', { name: /Lena wants to issue refunds/ })).toBeFocused();
});

test('connecting ChatGPT in the demo shows the real steps as a preview, and another app turns green by itself', async ({
  demo,
}) => {
  const noor = await demo.as('Noor Haddad');
  await noor.goto('/connect');
  await noor.getByText('ChatGPT', { exact: true }).click();
  await expect(noor.getByText(/ChatGPT can’t connect here. In your company you would do this/)).toBeVisible();
  await expect(noor.getByText('Only a preview')).toBeVisible();
  await expect(noor.getByRole('main').getByRole('link', { name: /Cursor|Claude Code/ })).toHaveCount(0);
  await expect(noor.getByRole('main').getByRole('button', { name: 'Copy' })).toHaveCount(0);
  await demo.connectAgent(noor, 'Helper');
  await expect(noor.getByRole('status').filter({ hasText: 'Helper is connected, last used just now.' })).toBeVisible();
});

const edit = { rider: 'Jule Peters', email: 'jule@new.example' };

test('a change that needs an OK is announced once, and never covers a page about it', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  const claude = await demo.connectAgent(mira, 'Claude');
  await mira.goto('/groups');
  await claude.call('rider_edit_rider_email', edit);
  const news = mira.getByRole('status').filter({ hasText: 'Claude needs your OK' });
  await expect(news).toContainText('jule@new.example');
  await expect(mira.getByRole('link', { name: 'For your OK 1 waits for your OK' })).toBeVisible();
  const go = async (name: string) => {
    await mira.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click();
    await expect(mira.getByRole('heading', { name, level: 1 })).toBeVisible();
  };
  await go('Watch it happen');
  await expect(news).toHaveCount(0);
  await go('My activity');
  await expect(news).toBeVisible();
  await go('Tools');
  await expect(news).toHaveCount(0);
  await go('Groups');
  await claude.call('rider_edit_rider_email', { ...edit, rider: 'Amir Sadeghi' });
  await news.getByRole('link', { name: 'Check it' }).click();
  await expect(mira.getByRole('img', { name: /is waiting for your OK/ })).toBeVisible();
  await mira.goto('/groups');
  await expect(mira.getByRole('heading', { name: 'Groups' })).toBeVisible();
  await expect(news).toHaveCount(0);
});

test('on a phone the news sits above the page and every button stays free', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  const claude = await demo.connectAgent(mira, 'Claude');
  await mira.setViewportSize({ width: 390, height: 844 });
  await mira.goto('/tools/tickets');
  await claude.call('rider_edit_rider_email', edit);
  const news = mira.getByRole('status').filter({ hasText: 'Claude needs your OK' });
  await expect(news).toBeVisible();
  const covered = async () =>
    await mira.evaluate(() => {
      const box = document.querySelector('[data-news]')?.getBoundingClientRect();
      const controls = [...document.querySelectorAll('main a, main button')].map((node) =>
        node.getBoundingClientRect(),
      );
      return controls.filter(({ top, bottom }) => box && top < box.bottom && bottom > box.top).length;
    });
  await expect.poll(covered).toBe(0);
});

test('asking from the search says what is missing at the field, and ends at the title of the page', async ({
  demo,
}) => {
  const noor = await demo.as('Noor Haddad');
  await noor.setViewportSize({ width: 390, height: 844 });
  await noor.getByRole('button', { name: 'Search', exact: true }).click();
  await noor.getByRole('combobox').fill('ask for billing');
  await noor.getByRole('option', { name: 'Ask for Billing admin' }).click();
  const asking = noor.getByRole('dialog', { name: 'Ask for Billing admin' });
  await asking.getByRole('textbox').fill('Refund ride 88213.');
  await asking.getByRole('button', { name: 'Send request' }).click();
  await expect(asking.getByText('Choose what you want to do.')).toBeVisible();
  await expect(asking.getByRole('radio', { name: /Look up only/ })).toBeFocused();
  await asking.getByText('Look up and change', { exact: true }).click();
  await asking.getByRole('button', { name: 'Send request' }).click();
  await expect(noor.getByRole('heading', { name: 'Billing admin', level: 1 })).toBeFocused();
  const notice = noor.getByRole('region', { name: 'Notifications' });
  await expect(notice.getByText('Selin has your request', { exact: true })).toBeVisible();
  const words = await notice.getByText('Selin has your request').boundingBox();
  const button = await notice.getByRole('link', { name: 'See it' }).boundingBox();
  expect(button?.y).toBeGreaterThan((words?.y ?? 0) + (words?.height ?? 0));
  expect(button?.width).toBeGreaterThan(300);
});

test('an answer leaves by itself once its tool is opened', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  await mira.goto('/tools/billing?ask=yes');
  await mira.getByRole('textbox', { name: 'What do you need it for?' }).fill('Refund ride 88213.');
  await mira.getByRole('dialog').getByText('Look up and change', { exact: true }).click();
  await mira.getByRole('button', { name: 'Send request' }).click();
  await expect(mira).toHaveURL(/billing$/);
  await expect(mira.getByRole('img', { name: 'You asked for Billing admin and are waiting for Selin.' })).toBeVisible();
  await mira.getByRole('link', { name: 'Groups' }).click();
  const selin = await demo.as('Selin Kaya');
  await selin.getByRole('link', { name: /^Decide: Mira/ }).click();
  await selin.getByRole('button', { name: 'Open for Mira' }).click();
  const news = mira.getByText('Selin opened Billing admin');
  await expect(news).toBeVisible();
  await mira.getByRole('link', { name: 'Tools', exact: true }).click();
  await mira
    .getByRole('main')
    .getByRole('link', { name: /Billing admin/ })
    .click();
  await expect(mira.getByRole('heading', { name: 'Why you have it' })).toBeVisible();
  await expect(news).toHaveCount(0);
});

test('names come first in the search, and commands open their dialog', async ({ demo }) => {
  const jonas = await demo.as('Jonas Weil');
  const first = jonas.getByRole('option').first();
  const search = async (text: string, option: string) => {
    await jonas.keyboard.press('ControlOrMeta+k');
    await jonas.keyboard.type(text);
    await expect(first).toContainText(option);
    await jonas.keyboard.press('Enter');
  };
  await search('dock help', 'Dock help');
  await expect(jonas.getByRole('heading', { name: 'Dock help' })).toBeFocused();
  await search('noor', 'Noor Haddad');
  await expect(jonas.getByRole('heading', { name: 'Noor Haddad' })).toBeFocused();
  await expect(jonas).toHaveTitle(/^Noor Haddad, Access/);
  for (const [text, option, dialog] of [
    ['invite', 'Invite people', 'Invite people'],
    ['new group', 'Make a group', 'New group'],
    ['tool for a group', 'Open a tool for a group', 'Which group gets a tool?'],
    ['pause all', 'Pause all AI apps', 'Pause all AI apps?'],
  ]) {
    await search(text, option);
    await expect(jonas.getByRole('dialog', { name: dialog })).toBeVisible();
    await jonas.keyboard.press('Escape');
    await expect(jonas.getByRole('dialog')).toHaveCount(0);
  }
  for (const [text, option] of [
    ['chatgpt', 'Connect your AI app'],
    ['privacy', 'What we store'],
    ['boss', 'My activity'],
    ['who sees', 'What we store'],
    ['wishes', 'Wishes'],
  ]) {
    await jonas.keyboard.press('ControlOrMeta+k');
    await jonas.keyboard.type(text);
    await expect(jonas.getByRole('option', { name: new RegExp(`^${option}`) })).toBeVisible();
    await jonas.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await expect(jonas.getByRole('dialog')).toHaveCount(0);
  }
});

test('a search without a result becomes a wish with the word already in it', async ({ demo }) => {
  const noor = await demo.as('Noor Haddad');
  await noor.keyboard.press('ControlOrMeta+k');
  await noor.keyboard.type('calendar');
  await expect(noor.getByRole('option')).toHaveText([
    /Ask for a tool we don’t have/,
    /Something not working\? Create a ticket/,
  ]);
  await noor.keyboard.press('Enter');
  await expect(noor.getByRole('textbox', { name: /What do you need/ })).toHaveValue('calendar');
});

test('picking a result keeps unsaved access changes until the person says so', async ({ demo }) => {
  const jonas = await demo.as('Jonas Weil');
  await jonas.goto('/access?who=everyone');
  await jonas.getByRole('button', { name: 'Change Tickets for Everyone' }).click();
  await jonas.getByRole('radiogroup', { name: 'Tickets for Everyone' }).getByText('Closed').click();
  await jonas.keyboard.press('ControlOrMeta+k');
  await jonas.keyboard.type('noor');
  await expect(jonas.getByRole('option').first()).toContainText('Noor Haddad');
  await jonas.keyboard.press('Enter');
  await jonas.getByRole('alertdialog').getByRole('button', { name: 'Keep editing' }).click();
  await expect(jonas.getByRole('status').filter({ hasText: '1 change not saved yet' })).toHaveCount(1);
  await expect(jonas.getByRole('dialog')).toHaveCount(0);
});

test('a wrong address says so and leads back', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Noor Haddad' }).click();
  await expect(page.getByRole('heading', { name: 'Tools', exact: true })).toBeVisible();
  const response = await page.goto('/no/such/page');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'There is no page here' })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Go to tools' }).click();
  await expect(page.getByRole('heading', { name: 'Tools', exact: true })).toBeVisible();
});

test('the watch page says when there is nothing to ask', async ({ demo }) => {
  const selin = await demo.as('Selin Kaya');
  await selin.goto('/watch');
  await expect(selin.getByText('Billing admin is already open for Selin')).toBeVisible();
  await expect(selin.getByRole('button', { name: 'Send' })).toHaveCount(0);
  await expect(selin.getByRole('main').getByRole('button', { name: 'Start the demo over' })).toBeVisible();
});

test('withdrawing a request says so and keeps the keyboard on the page', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  const claude = await demo.connectAgent(mira, 'Claude');
  await claude.call('request_access', { tool: 'billing', level: 'look', reason: 'Check ride 88213.' });
  await mira.goto('/requests');
  await mira
    .getByRole('main')
    .getByRole('link', { name: /Billing admin/ })
    .click();
  await mira.getByRole('button', { name: 'Withdraw request' }).press('Enter');
  await expect(mira.getByRole('region', { name: 'Notifications' })).toContainText('Request withdrawn');
  await expect(mira.getByRole('heading', { name: 'You withdrew the request' })).toBeFocused();
});
