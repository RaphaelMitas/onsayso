import { ConvexError } from 'convex/values';
import { useSyncExternalStore } from 'react';
import { problemOf } from './useRun';

type Address = { endpoint: string; p256dh: string; auth: string };
type Here = {
  endpoint: string | null | undefined;
  step: 'allowing' | 'gettingReady' | null;
  problem: string | null;
};

const WORKER = '/sw.js';
const PATIENCE_MS = 5 * 60_000;
const BLOCKED =
  'This browser blocks messages from this address. Allow notifications next to the address bar, then try again.';
const NOT_ANSWERED =
  'Messages are still off, because the question of your browser was closed. Try again and allow them.';
const NO_SERVICE =
  'The message service of your browser said no. Some browsers, for example Brave, have it switched off in their settings.';
const NO_ANSWER =
  'Your browser is still not ready for messages. The computer may be very busy, or the network blocks it. Try again later.';

const never = () => () => {};
const listeners = new Set<() => void>();
const unknown: Here = { endpoint: undefined, step: null, problem: null };
let here = unknown;

function update(change: Partial<Here>) {
  here = { ...here, ...change };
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
  if (here.endpoint === undefined) {
    void subscriptionHere().then((found) => update({ endpoint: found?.endpoint ?? null }));
  }
  return () => listeners.delete(listener);
}

export const useHere = () =>
  useSyncExternalStore(
    listen,
    () => here,
    () => unknown,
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

async function askToAllow() {
  const answer = await Notification.requestPermission();
  if (answer !== 'granted') throw new ConvexError(answer === 'denied' ? BLOCKED : NOT_ANSWERED);
}

const nameOf = (error: unknown) => (error instanceof DOMException ? error.name : null);

async function subscribe(applicationServerKey: string) {
  await navigator.serviceWorker.register(WORKER);
  const { pushManager } = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey };
  try {
    return await pushManager.subscribe(options).catch(async (error: unknown) => {
      if (nameOf(error) !== 'InvalidStateError') throw error;
      await (await pushManager.getSubscription())?.unsubscribe();
      return await pushManager.subscribe(options);
    });
  } catch (error) {
    throw new ConvexError(nameOf(error) === 'NotAllowedError' ? BLOCKED : NO_SERVICE);
  }
}

const noAnswer = () =>
  new Promise<never>((_, reject) => setTimeout(() => reject(new ConvexError(NO_ANSWER)), PATIENCE_MS));

type Server = { loadKey: () => Promise<string>; add: (address: Address) => Promise<unknown> };

export async function startHere({ loadKey, add }: Server) {
  update({ step: 'allowing', problem: null });
  try {
    await askToAllow();
    update({ step: 'gettingReady' });
    const subscription = await Promise.race([loadKey().then(subscribe), noAnswer()]);
    const { endpoint } = subscription;
    const { p256dh = '', auth = '' } = subscription.toJSON().keys ?? {};
    await add({ endpoint, p256dh, auth });
    update({ step: null, endpoint });
  } catch (error) {
    update({ step: null, problem: problemOf(error) });
  }
}

export async function stopHere() {
  const subscription = await subscriptionHere();
  await subscription?.unsubscribe();
  update({ endpoint: null, problem: null });
  return subscription?.endpoint ?? null;
}
