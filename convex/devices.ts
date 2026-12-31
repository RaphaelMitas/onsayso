import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { action, env, internalAction, internalMutation, internalQuery, mutation, query } from './_generated/server';
import { refuse } from './lib/refuse';
import { isPublicDemo } from './lib/publicDemo';
import { devicesOf, MAX_DEVICES, message, ring } from './lib/ring';
import { tell } from './lib/tell';
import { log, requirePerson } from './lib/viewer';
import type { PushKeys } from './lib/webPush';
import { isPushAddress, newPushKeys, push } from './lib/webPush';

const MAX_NAME = 40;
const RETRY_MS = 60_000;
const HELLO_MS = 10 * 60_000;
const NEW_DEVICE_MS = 24 * 60 * 60_000;

const pushKeys = { publicKey: v.string(), privateKey: v.string() };

async function deviceAt(ctx: QueryCtx, endpoint: string) {
  return await ctx.db
    .query('devices')
    .withIndex('by_endpoint', (q) => q.eq('endpoint', endpoint))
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

export const savedKeys = internalQuery({
  args: {},
  handler: async (ctx): Promise<PushKeys | null> => {
    const saved = await ctx.db.query('pushKeys').first();
    return saved && { publicKey: saved.publicKey, privateKey: saved.privateKey };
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
    const saved = await ctx.runQuery(internal.devices.savedKeys, {});
    return saved?.publicKey ?? (await ctx.runMutation(internal.devices.keepKeys, await newPushKeys()));
  },
});

async function announce(ctx: MutationCtx, person: Doc<'people'>, name: string) {
  const words = { title: 'A new device gets your messages', text: 'Was that not you? Open this and stop it.' };
  await ring(ctx, [person], { quiet: words, full: words, path: '/requests', lastsMs: NEW_DEVICE_MS });
  await tell(ctx, [person], {
    subject: words.title,
    lines: [`Messages for you now also arrive on: ${name}.`, 'If that was not you, stop it and tell an admin.'],
    button: { label: 'See your devices', path: '/requests' },
  });
  await log(ctx, {
    kind: 'person.changed',
    actorId: person._id,
    personId: person._id,
    detail: `Turned on messages: ${name}`,
  });
}

export const add = mutation({
  args: { personId: v.id('people'), endpoint: v.string(), p256dh: v.string(), auth: v.string(), name: v.string() },
  handler: async (ctx, { personId, name: givenName, ...address }) => {
    const person = await requirePerson(ctx);
    if (person._id !== personId) refuse('Someone else signed in here in the meantime. Press the button again.');
    if (isPublicDemo()) refuse('Many people share this demo, so it sends no messages.');
    if (!isPushAddress(address)) refuse('This browser can’t get messages. Try Chrome, Edge, Firefox or Safari.');
    const known = await deviceAt(ctx, address.endpoint);
    if (known) await ctx.db.delete('devices', known._id);
    const others = await devicesOf(ctx, person._id);
    if (others.length === MAX_DEVICES) refuse('You already get messages on 10 devices. Stop one of them first.');
    const name = givenName.trim().slice(0, MAX_NAME) || 'A browser';
    if (known?.personId !== person._id) await announce(ctx, person, name);
    const deviceId = await ctx.db.insert('devices', { ...address, personId, name, saysMore: false });
    await ctx.scheduler.runAfter(0, internal.devices.send, {
      deviceId,
      message: {
        title: 'It works',
        text: 'You get a message like this when something needs you.',
        path: '/requests',
        until: Date.now() + HELLO_MS,
      },
    });
  },
});

export const sayMore = mutation({
  args: { endpoint: v.string(), saysMore: v.boolean() },
  handler: async (ctx, { endpoint, saysMore }) => {
    const device = await ownDevice(ctx, endpoint);
    if (device) await ctx.db.patch('devices', device._id, { saysMore });
  },
});

export const remove = mutation({
  args: { endpoint: v.string() },
  handler: async (ctx, { endpoint }) => {
    const device = await ownDevice(ctx, endpoint);
    if (device) await ctx.db.delete('devices', device._id);
  },
});

export const reachable = internalQuery({
  args: { deviceId: v.id('devices') },
  handler: async (ctx, { deviceId }): Promise<Doc<'devices'> | null> => {
    const device = await ctx.db.get('devices', deviceId);
    const person = device && (await ctx.db.get('people', device.personId));
    return person?.status === 'active' ? device : null;
  },
});

export const forget = internalMutation({
  args: { deviceId: v.id('devices') },
  handler: async (ctx, { deviceId }) => {
    if (await ctx.db.get('devices', deviceId)) await ctx.db.delete('devices', deviceId);
  },
});

export const send = internalAction({
  args: { deviceId: v.id('devices'), message, isRetry: v.optional(v.boolean()) },
  handler: async (ctx, { deviceId, message: { until, ...words }, isRetry = false }): Promise<void> => {
    const address = await ctx.runQuery(internal.devices.reachable, { deviceId });
    const keys = await ctx.runQuery(internal.devices.savedKeys, {});
    const seconds = Math.floor((until - Date.now()) / 1000);
    if (!address || !keys || !env.APP_URL || seconds <= 0) return;
    const result = await push({ address, keys, contact: env.APP_URL, words: JSON.stringify(words), seconds });
    if (result === 'gone') await ctx.runMutation(internal.devices.forget, { deviceId });
    if (result === 'failed' && !isRetry) {
      await ctx.scheduler.runAfter(RETRY_MS, internal.devices.send, {
        deviceId,
        message: { ...words, until },
        isRetry: true,
      });
    }
  },
});
