import { expect, test } from './demo';

test('an admin starts a pilot, gets the message to send, and sees it under this week', async ({ demo }) => {
  const jonas = await demo.as('Jonas Weil');
  await jonas.getByRole('link', { name: 'This week' }).click();
  await expect(jonas.getByText('1 wish for a tool you don’t have yet')).toBeVisible();
  await jonas.getByRole('link', { name: 'Set up a pilot' }).click();
  await jonas.getByRole('combobox', { name: 'Find a group' }).fill('support');
  await jonas.keyboard.press('Enter');
  await jonas.getByRole('checkbox', { name: /Billing admin/ }).click();
  await jonas.getByRole('button', { name: 'Start the pilot' }).click();
  await jonas.getByRole('dialog').getByRole('button', { name: 'Open for 3 people' }).click();
  await expect(jonas.getByRole('heading', { name: 'The pilot with Support is on' })).toBeFocused();
  await expect(jonas.getByText('let your AI app work in Billing admin')).toBeVisible();
  await jonas.getByRole('link', { name: 'See how it goes' }).click();
  await expect(jonas.getByRole('heading', { name: 'Pilot, day 1 of 30' })).toBeVisible();
  const mira = await demo.as('Mira Adler');
  await mira.goto('/tools/billing');
  await expect(mira.getByText(/Through Support/).first()).toBeVisible();
});

test('the last three months fit on one printed page, and only people who may see numbers get it', async ({ demo }) => {
  const jonas = await demo.as('Jonas Weil');
  await jonas.goto('/report');
  await expect(jonas.getByText('Within 1 hour')).toBeVisible();
  await jonas.getByRole('textbox', { name: 'How long did a request take before?' }).fill('a week, by email');
  await jonas.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(jonas.getByText('Before: a week, by email.')).toBeVisible();
  const pdf = (await jonas.pdf({ format: 'A4' })).toString('latin1');
  expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(1);

  const mira = await demo.as('Mira Adler');
  await mira.goto('/report');
  await expect(mira.getByRole('heading', { name: 'You can’t open this page' })).toBeVisible();
  await mira.goto('/overview');
  await expect(mira.getByRole('heading', { name: 'Only admins can open this page' })).toBeVisible();
});
