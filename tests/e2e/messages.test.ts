import { expect, test } from './demo';

test('watching shows the message the owner gets, and it names nobody but the person who asks', async ({ demo }) => {
  const mira = await demo.as('Mira Adler');
  await mira.goto('/watch');
  await mira.getByRole('button', { name: 'Send', exact: true }).click();
  const message = mira.getByRole('figure', { name: /this arrives on their phone/ });
  await expect(message).toContainText('Mira needs your decision');
  await expect(message).not.toContainText('14.20');
  await mira.getByRole('button', { name: 'Be Selin and decide' }).click();
  await expect(mira.getByRole('heading', { name: /Mira wants to/ })).toBeVisible();
});

test('turning messages on says why it did not work, can be tried again, and goes on while you look elsewhere', async ({
  demo,
}) => {
  const selin = await demo.as('Selin Kaya');
  await selin.goto('/requests');
  await selin.evaluate(() => {
    Notification.requestPermission = async () => 'granted';
    PushManager.prototype.subscribe = async () => await Promise.reject(new DOMException('no', 'AbortError'));
  });
  await selin.getByRole('button', { name: 'Tell me on this device' }).click();
  await expect(
    selin.getByRole('alert').filter({ hasText: 'The message service of your browser said no' }),
  ).toBeVisible();

  await selin.evaluate(() => {
    PushManager.prototype.subscribe = async () => await new Promise(() => {});
  });
  await selin.getByRole('button', { name: 'Try again' }).click();
  await expect(selin.getByText('Your browser is now signing up for messages')).toBeVisible();
  await expect(selin.getByText('You can go on working here')).toBeVisible();
  await selin.getByRole('link', { name: /^For your OK/ }).click();
  await expect(selin.getByRole('heading', { name: 'For your OK' })).toBeVisible();
  await expect(selin.getByText('Your browser is now signing up for messages')).toBeVisible();
});
