import { expect, test } from './demo';

test('after a yes, Selin lets small refunds go ahead, and the big one waits', async ({ demo }) => {
  const selin = await demo.as('Selin Kaya');
  await selin.getByRole('link', { name: /Requests/ }).click();
  await selin.getByRole('link', { name: /Lena Okafor/ }).click();
  await selin.getByRole('button', { name: 'Allow this once' }).click();
  await expect(selin.getByText('46 of the last 50 would not have needed a yes')).toBeVisible();
  await selin.getByRole('link', { name: 'Set a limit' }).click();

  const outcome = selin.getByText(/^Of the last 50,/);
  await expect(outcome).toContainText('46 would have gone ahead and 4 would have come to you');
  await expect(selin.getByText(/At worst, if every AI app goes wrong, 250 euros go out in 24 hours/)).toBeVisible();
  const slider = selin.getByRole('slider', { name: 'Amount that is fine' });
  await slider.press('ArrowLeft');
  await expect(slider).toHaveAttribute('aria-valuetext', '40 euros');
  await expect(outcome).not.toContainText('46 would');
  await slider.press('ArrowRight');
  await selin.getByRole('button', { name: 'Use this limit' }).click();

  await expect(selin.getByText('Go ahead up to 50 euros')).toBeVisible();
  await selin.getByRole('button', { name: 'Try it' }).click();
  const happened = selin.getByRole('list', { name: 'What happened' });
  await expect(happened).toContainText('Refund €12.50 to Nora BlumWent ahead');
  await expect(happened).toContainText('Refund €120.00 to Theo MartenWaits for you');
  await expect(selin.getByText('1 went ahead by itself in the last 24 hours, 12.50 euros.')).toBeVisible();

  await selin.getByRole('link', { name: 'Decide' }).click();
  await expect(selin.getByText('120 euros is above the limit of 50 euros.')).toBeVisible();
  await selin.getByRole('button', { name: 'Allow this once' }).click();
  await expect(selin.getByText('It was used: Refund €120.00 to Theo Marten.')).toBeVisible();

  await selin.goto('/requests');
  await expect(selin.getByText('Issue refunds: 1 went ahead by itself in the last 24 hours')).toBeVisible();
});
