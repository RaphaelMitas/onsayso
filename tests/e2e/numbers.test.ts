import { expect, test } from './demo';

test('an admin starts a pilot, gets the message to send, and ends it with a decision that closes what it opened', async ({
  demo,
}) => {
  const jonas = await demo.as('Jonas Weil');
  await jonas.getByRole('link', { name: 'This week' }).click();
  await expect(jonas.getByText('1 wish for a tool you don’t have yet')).toBeVisible();
  await jonas.getByRole('link', { name: 'Set up a pilot' }).click();
  await jonas.getByRole('combobox', { name: 'Find a group' }).fill('support');
  await expect(jonas.getByRole('option')).toHaveCount(1);
  await jonas.keyboard.press('Enter');
  await jonas.getByRole('checkbox', { name: /Billing admin/ }).click();
  await jonas.getByRole('checkbox', { name: /Tickets/ }).click();
  await jonas.getByRole('button', { name: 'Start the pilot' }).click();
  await expect(jonas.getByRole('dialog')).toContainText(
    'Tickets is already open to everyone: look up and change. The pilot does not limit that.',
  );
  await jonas.getByRole('dialog').getByRole('button', { name: 'Open for 3 people' }).click();
  await expect(jonas.getByRole('heading', { name: 'The pilot with Support is on' })).toBeFocused();
  await expect(jonas.getByText('let your AI app work in Billing admin and Tickets')).toBeVisible();
  await jonas.getByRole('link', { name: 'See how it goes' }).click();
  await expect(jonas.getByRole('heading', { name: 'Pilot, day 1 of 30' })).toBeVisible();
  const mira = await demo.as('Mira Adler');
  await mira.goto('/tools/billing');
  await expect(mira.getByText(/Through Support/).first()).toBeVisible();

  await jonas.getByRole('link', { name: 'End the pilot' }).click();
  await jonas.getByRole('radio', { name: /Stop/ }).click();
  await expect(jonas.getByText('Then 3 people lose Billing admin.')).toBeVisible();
  await jonas.getByRole('textbox', { name: 'Why, in one sentence?' }).fill('Refunds stay with Finance.');
  await jonas.getByRole('button', { name: 'End the pilot' }).click();
  await expect(jonas.getByText('Now as before the pilot: Billing admin.')).toBeVisible();
  await expect(mira.getByText(/Through Support/)).toHaveCount(0);
  await jonas.goto('/overview');
  await expect(jonas.getByText('The last pilot ended with: stop.')).toBeVisible();
  await jonas.getByRole('link', { name: /^Support, 1 day: stop/ }).click();
  await expect(jonas.getByText('“Refunds stay with Finance.”')).toBeVisible();
});

test('each line of this week opens exactly those changes, with the person they are about', async ({ demo }) => {
  const jonas = await demo.as('Jonas Weil');
  await jonas.goto('/access');
  await jonas.getByRole('link', { name: 'Selin Kaya' }).click();
  await expect(jonas.getByRole('heading', { name: 'About Selin' })).toBeVisible();
  await jonas.getByRole('button', { name: 'Make an admin' }).click();
  await jonas.getByRole('dialog').getByRole('button', { name: 'Make an admin' }).click();
  await expect(jonas.getByRole('dialog')).toHaveCount(0);
  await jonas.goto('/overview');
  await jonas.getByRole('link', { name: /Something changed for a person/ }).click();
  await expect(jonas.getByText('1 change', { exact: true })).toBeVisible();
  await expect(jonas.getByText('Made an admin: Selin Kaya')).toBeVisible();
});

test('a works council reads what is stored in German', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  await mira.goto('/what-we-store');
  await mira.getByRole('radio', { name: 'Deutsch' }).click();
  await expect(mira.getByRole('heading', { name: 'Was wir speichern' })).toBeVisible();
  await mira.reload();
  await expect(mira.getByText('Ihre Gespräche mit einer KI-App.')).toBeVisible();
});

test('the last three months fit on one printed page, and only people who may see numbers get it', async ({ demo }) => {
  const jonas = await demo.as('Jonas Weil');
  await jonas.goto('/report');
  await expect(jonas.getByText('Within 1 hour')).toBeVisible();
  await jonas.getByRole('textbox', { name: 'How long did a request take before?' }).fill('a week, by email');
  await jonas.getByRole('button', { name: 'Save: How long did a request take before?' }).click();
  await expect(jonas.getByText('Before: a week, by email.')).toBeVisible();
  const pdf = (await jonas.pdf({ format: 'A4' })).toString('latin1');
  expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(1);

  const mira = await demo.as('Mira Adler');
  await mira.goto('/report');
  await expect(mira.getByRole('heading', { name: 'You can’t open this page' })).toBeVisible();
  await mira.goto('/overview');
  await expect(mira.getByRole('heading', { name: 'Only admins can open this page' })).toBeVisible();
});
