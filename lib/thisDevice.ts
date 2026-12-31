import { ConvexError } from 'convex/values';
import { useSyncExternalStore } from 'react';

type Address = { endpoint: string; p256dh: string; auth: string };

const WORKER = '/sw.js';
const BLOCKED = 'This browser blocks messages from this address. Allow them in its settings, then try again.';
const NO_SERVICE = 'This browser can’t get messages. Try Chrome, Edge, Firefox or Safari.';

const TOO_SLOW = 'Your browser is not ready for messages yet. Try again in a minute.';
const PATIENCE_MS = 45_000;

const never = () => () => {};
const listeners = new Set<() => void>();
let endpointHere: string | null | undefined;
let starting: Promise<PushSubscription> | null = null;

function keep(endpoint: string | null) {
  endpointHere = endpoint;
  for (const listener of listeners) listener();
}

const canGetMessages = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function isAppleTouch() {
  const isTouchMac = navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1;
  return /iPhone|iPad/.test(navigator.userAgent) || isTouchMac;
}

function abilityHere() {
  if (canGetMessages()) return 'ready';
  return isAppleTouch() && window.isSecureContext ? 'needsHomeScreen' : 'none';
}

async function subscriptionHere() {
  if (!canGetMessages()) return null;
  const registration = await navigator.serviceWorker.getRegistration(WORKER);
  return (await registration?.pushManager.getSubscription()) ?? null;
}

function listen(listener: () => void) {
  listeners.add(listener);
  if (endpointHere === undefined) void subscriptionHere().then((found) => keep(found?.endpoint ?? null));
  return () => listeners.delete(listener);
}

export const useEndpointHere = () =>
  useSyncExternalStore(
    listen,
    () => endpointHere,
    () => undefined,
  );

export const useAbilityHere = () => useSyncExternalStore(never, abilityHere, () => undefined);

export function nameHere() {
  const { userAgent } = navigator;
  const named = (names: [RegExp, string][]) => names.find(([pattern]) => pattern.test(userAgent))?.[1];
  if (isAppleTouch()) return userAgent.includes('iPhone') ? 'iPhone' : 'iPad';
  const browser = named([
    [/Edg/, 'Edge'],
    [/Firefox/, 'Firefox'],
    [/Chrome/, 'Chrome'],
    [/Safari/, 'Safari'],
  ]);
  const computer = named([
    [/Android/, 'Android'],
    [/Macintosh/, 'Mac'],
    [/Windows/, 'Windows'],
    [/Linux/, 'Linux'],
  ]);
  return [browser ?? 'A browser', computer].filter(Boolean).join(' on ');
}

async function subscribe(applicationServerKey: string) {
  await navigator.serviceWorker.register(WORKER);
  const { pushManager } = await navigator.serviceWorker.ready;
  await (await pushManager.getSubscription())?.unsubscribe();
  return await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey }).catch(() => {
    starting = null;
    throw new ConvexError(NO_SERVICE);
  });
}

const tooSlow = () =>
  new Promise<never>((_, reject) => setTimeout(() => reject(new ConvexError(TOO_SLOW)), PATIENCE_MS));

export async function startHere(loadKey: () => Promise<string>): Promise<Address> {
  if ((await Notification.requestPermission()) !== 'granted') throw new ConvexError(BLOCKED);
  const applicationServerKey = await loadKey();
  starting ??= subscribe(applicationServerKey);
  const subscription = await Promise.race([starting, tooSlow()]);
  starting = null;
  const { p256dh = '', auth = '' } = subscription.toJSON().keys ?? {};
  keep(subscription.endpoint);
  return { endpoint: subscription.endpoint, p256dh, auth };
}

export async function stopHere() {
  const subscription = await subscriptionHere();
  await subscription?.unsubscribe();
  keep(null);
  return subscription?.endpoint ?? null;
}
