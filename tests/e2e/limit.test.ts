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
  await selin.setViewportSize({ width: 390, height: 844 });
  const slider = selin.getByRole('slider', { name: 'Amount that is fine' });
  const handle = await slider.locator('..').boundingBox();
  const bar = await selin.getByRole('navigation').last().boundingBox();
  expect((handle?.y ?? 844) + (handle?.height ?? 0)).toBeLessThan(bar?.y ?? 0);
  await slider.press('ArrowLeft');
  await expect(slider).toHaveAttribute('aria-valuetext', '40 euros');
  await expect(outcome).not.toContainText('46 would');
  await slider.press('ArrowRight');
  await selin.getByRole('button', { name: 'Use this limit' }).click();
  await expect(selin.getByText('Go ahead up to 50 euros')).toBeVisible();

  const mira = await demo.as('Mira Adler');
  const { call } = await demo.connectAgent(mira, 'Claude');
  const access = { tool: 'billing', level: 'change', reason: 'I do refunds now.' };
  expect(await call('request_access', access)).toContain('Asked Selin Kaya');
  await selin.goto('/requests');
  await selin.getByRole('link', { name: /Mira Adler/ }).click();
  await selin.getByRole('button', { name: 'Open for Mira' }).click();
  await expect(selin.getByRole('heading', { name: /is open for Mira/ })).toBeVisible();

  const refund = (ride: string, rider: string, amount: string) => ({
    action: 'billing_create_refund',
    input: { ride, rider, amount },
  });
  expect(await call('run_action', refund('88213', 'Jule Peters', '14.20'))).toContain('Refunded');
  const big = refund('88121', 'Theo Marten', '120.00');
  expect(await call('run_action', big)).toContain('This is above the limit of 50 euros.');
  const reason = 'The dock never locked.';
  expect(await call('request_access', { ...access, reason, ...big })).toContain('Asked Selin Kaya');

  await selin.goto('/requests');
  await expect(selin.getByText('Issue refunds: 1 went ahead without a yes in the last 24 hours')).toBeVisible();
  await selin
    .getByRole('link', { name: /Mira Adler/ })
    .first()
    .click();
  await selin.getByRole('button', { name: 'Allow this once' }).click();
  expect(await call('run_action', big)).toContain('Refunded');
  await expect(selin.getByText('It was used: Refund €120.00 to Theo Marten.')).toBeVisible();

  await selin.goto('/tools/billing?tab=actions');
  await selin.getByRole('combobox', { name: 'When AI apps use “Issue refunds”' }).click();
  await selin.getByRole('option', { name: 'Always ask, no exceptions' }).click();
  await expect(selin.getByText('The big ones then no longer come to the owner.')).toBeVisible();
});
