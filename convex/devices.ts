import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { action, env, internalAction, internalMutation, internalQuery, mutation, query } from './_generated/server';
import { short } from './lib/describe';
import { withoutLinks } from './lib/mask';
import { refuse } from './lib/refuse';
import { isPublicDemo } from './lib/publicDemo';
import type { About } from './lib/ring';
import { about, devicesOf, MAX_DEVICES, ring } from './lib/ring';
import { tell } from './lib/tell';
import { log, requirePerson } from './lib/viewer';
import { isPushAddress, newPushKeys, push, pushAddress, pushKeys } from './lib/webPush';
import { newsFor } from './notify';

const MAX_NAME = 40;
const MAX_TITLE = 90;
const MAX_TEXT = 160;
const RETRY_MS = 60_000;
const LAST_WORDS_MS = 10 * 60_000;
const NOT_YOU = 'Was that not you? Open this and check your devices.';
const HELLO = 'You get a message like this when something needs you.';

type DeviceChange = Extract<About, { type: 'device' }>['change'];

const deviceNews: Record<DeviceChange, { here: string; elsewhere: string }> = {
  added: { here: 'It works', elsewhere: 'A new device gets your messages' },
  stopped: { here: 'Messages are off on this device', elsewhere: 'A device no longer gets your messages' },
  changed: { here: 'What messages say here was changed', elsewhere: 'What messages say on a device was changed' },
};

async function deviceAt(ctx: QueryCtx, endpoint: string) {
  return await ctx.db
    .query('devices')
    .withIndex('by_endpoint', (q) => q.eq('endpoint', endpoint).eq('isStopped', false))
    .unique();
}

async function ownDevice(ctx: QueryCtx, endpoint: string) {
  const person = await requirePerson(ctx);
  const device = await deviceAt(ctx, endpoint);
  return device?.personId === person._id ? device : null;
}

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const devices = await devicesOf(ctx, (await requirePerson(ctx))._id);
    return devices.map(({ endpoint, name, saysMore, _creationTime: since }) => ({ endpoint, name, saysMore, since }));
  },
});

export const keepKeys = internalMutation({
  args: pushKeys,
  handler: async (ctx, keys): Promise<string> => {
    const saved = await ctx.db.query('pushKeys').first();
    if (saved) return saved.publicKey;
    await ctx.db.insert('pushKeys', keys);
    return keys.publicKey;
  },
});

export const publicKey = action({
  args: {},
  handler: async (ctx): Promise<string> => {
    if (!(await ctx.auth.getUserIdentity())) refuse('Sign in first.');
    return await ctx.runMutation(internal.devices.keepKeys, await newPushKeys());
  },
});

async function announce(ctx: MutationCtx, device: Doc<'devices'>, change: DeviceChange, actorId: Id<'people'>) {
  const person = await ctx.db.get('people', device.personId);
  if (!person) return;
  await ring(ctx, [person], { type: 'device', deviceId: device._id, change });
  await tell(ctx, [person], {
    subject: deviceNews[change].elsewhere,
    lines: ['If that was not you, check your devices and tell an admin.'],
    button: { label: 'See your devices', path: '/requests' },
  });
  await log(ctx, {
    kind: 'person.changed',
    actorId,
    personId: person._id,
    detail: `Messages ${change} on: ${device.name}`,
  });
}

async function stop(ctx: MutationCtx, device: Doc<'devices'>, actorId: Id<'people'>) {
  await announce(ctx, device, 'stopped', actorId);
  await ctx.db.patch('devices', device._id, { isStopped: true });
  await ctx.scheduler.runAfter(LAST_WORDS_MS, internal.devices.forget, { deviceIds: [device._id] });
}

export const add = mutation({
  args: { ...pushAddress.fields, personId: v.id('people'), name: v.string() },
  handler: async (ctx, { personId, name, ...address }) => {
    const person = await requirePerson(ctx);
    if (person._id !== personId) refuse('Someone else signed in here in the meantime. Press the button again.');
    if (isPublicDemo()) refuse('Many people share this demo, so it sends no messages.');
    if (!isPushAddress(address)) refuse('This browser can’t get messages. Try Chrome, Edge, Firefox or Safari.');
    const known = await deviceAt(ctx, address.endpoint);
    const hasSameKeys = known?.p256dh === address.p256dh && known.auth === address.auth;
    if (known?.personId === personId && hasSameKeys) return;
    if (known) await stop(ctx, known, personId);
    if ((await devicesOf(ctx, personId)).length === MAX_DEVICES) {
      refuse('You already get messages on 10 devices. Stop one of them first.');
    }
    const deviceId = await ctx.db.insert('devices', {
      ...address,
      personId,
      name: short(withoutLinks(name), MAX_NAME) || 'A browser',
      saysMore: false,
      isStopped: false,
    });
    const device = await ctx.db.get('devices', deviceId);
    if (device) await announce(ctx, device, 'added', personId);
  },
});

export const sayMore = mutation({
  args: { endpoint: v.string(), saysMore: v.boolean() },
  handler: async (ctx, { endpoint, saysMore }) => {
    const device = await ownDevice(ctx, endpoint);
    if (!device || device.saysMore === saysMore) return;
    await ctx.db.patch('devices', device._id, { saysMore });
    await announce(ctx, device, 'changed', device.personId);
  },
});

export const remove = mutation({
  args: { endpoint: v.string() },
  handler: async (ctx, { endpoint }) => {
    const device = await ownDevice(ctx, endpoint);
    if (device) await stop(ctx, device, device.personId);
  },
});

export const forget = internalMutation({
  args: { deviceIds: v.array(v.id('devices')) },
  handler: async (ctx, { deviceIds }) => {
    for (const deviceId of deviceIds) {
      if (await ctx.db.get('devices', deviceId)) await ctx.db.delete('devices', deviceId);
    }
  },
});

function pathFor({ subject }: Doc<'people'>, path: string) {
  if (!env.DEMO_JWKS || !subject) return path;
  return `/api/demo/open?${new URLSearchParams({ person: subject, next: path })}`;
}

function deviceWords({ deviceId, change }: Extract<About, { type: 'device' }>, { _id }: Doc<'devices'>) {
  const isHere = _id === deviceId;
  return {
    title: deviceNews[change][isHere ? 'here' : 'elsewhere'],
    text: isHere && change === 'added' ? HELLO : NOT_YOU,
  };
}

export const letters = internalQuery({
  args: { personId: v.id('people'), about },
  handler: async (ctx, { personId, about: what }) => {
    const keys = await ctx.db.query('pushKeys').first();
    const person = await ctx.db.get('people', personId);
    if (!keys || person?.status !== 'active') return [];
    const devices = await devicesOf(ctx, personId);
    const changed = what.type === 'device' ? await ctx.db.get('devices', what.deviceId) : null;
    if (changed?.isStopped) devices.push(changed);
    const news = what.type === 'device' ? null : await newsFor(ctx, person, what);
    const path = pathFor(person, news?.path ?? '/requests');
    return devices.flatMap((device) => {
      const { _id: deviceId, endpoint, p256dh, auth } = device;
      const words = what.type === 'device' ? deviceWords(what, device) : news?.[device.saysMore ? 'full' : 'quiet'];
      if (!words) return [];
      const message = { title: short(words.title, MAX_TITLE), text: short(words.text, MAX_TEXT), path };
      return [{ deviceId, address: { endpoint, p256dh, auth }, words: JSON.stringify(message), keys }];
    });
  },
});

export const send = internalAction({
  args: { personId: v.id('people'), about, until: v.number(), again: v.optional(v.array(v.id('devices'))) },
  handler: async (ctx, { again, until, ...what }): Promise<void> => {
    const contact = env.APP_URL;
    const seconds = Math.floor((until - Date.now()) / 1000);
    if (!contact || seconds <= 0) return;
    const wanted = await ctx.runQuery(internal.devices.letters, what);
    const results = await Promise.all(
      wanted
        .filter(({ deviceId }) => again?.includes(deviceId) ?? true)
        .map(async ({ deviceId, ...letter }) => ({
          deviceId,
          result: await push({ ...letter, contact, seconds }),
        })),
    );
    const devicesThat = (ended: string) =>
      results.filter(({ result }) => result === ended).map((each) => each.deviceId);
    const [gone, failed] = [devicesThat('gone'), devicesThat('failed')];
    if (gone.length > 0) await ctx.runMutation(internal.devices.forget, { deviceIds: gone });
    if (failed.length > 0 && !again) {
      await ctx.scheduler.runAfter(RETRY_MS, internal.devices.send, { ...what, until, again: failed });
    }
  },
});
