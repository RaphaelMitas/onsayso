import { expect, test } from './demo';

const NOWHERE = 'https://nobody-is-here.push.apple.com/e2e';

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

test('signing out ends the messages, also when the browser has lost its connection', async ({ demo }) => {
  const selin = await demo.as('Selin Kaya');
  let isCut = false;
  await selin.routeWebSocket(/\/sync$/, (browser) => {
    const server = browser.connectToServer();
    browser.onMessage((message) => (isCut ? undefined : server.send(message)));
    server.onMessage((message) => (isCut ? undefined : browser.send(message)));
  });
  await selin.goto('/requests');
  await selin.evaluate(async (endpoint) => {
    const { publicKey } = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const text = (bytes: Uint8Array) =>
      btoa(String.fromCharCode(...bytes))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replaceAll('=', '');
    const p256dh = text(new Uint8Array(await crypto.subtle.exportKey('raw', publicKey)));
    const auth = text(crypto.getRandomValues(new Uint8Array(16)));
    Notification.requestPermission = async () => 'granted';
    PushManager.prototype.subscribe = async () =>
      Object.assign(Object.create(PushSubscription.prototype), {
        toJSON: () => ({ endpoint, keys: { p256dh, auth } }),
      });
    Object.defineProperty(PushSubscription.prototype, 'endpoint', { value: endpoint });
  }, NOWHERE);
  await selin.getByRole('button', { name: 'Tell me on this device' }).click();
  await expect(selin.getByText('You get a message on this device when something needs you.')).toBeVisible();
  await selin.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(selin.getByRole('dialog').getByText(/^This device, turned on/)).toBeVisible();
  await selin.keyboard.press('Escape');

  isCut = true;
  await selin.getByRole('button', { name: 'Be someone else' }).click();
  await selin.getByRole('button', { name: 'Leave the demo' }).click();
  await expect(selin.getByRole('button', { name: 'Selin Kaya' })).toBeVisible();

  const again = await demo.as('Selin Kaya');
  await again.goto('/requests');
  await expect(again.getByText('Get a message when someone needs your decision.')).toBeVisible();
});
