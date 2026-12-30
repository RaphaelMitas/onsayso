import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { action, env, internalAction, internalMutation, internalQuery, mutation, query } from './_generated/server';
import { refuse } from './lib/refuse';
import { devicesOf, MAX_DEVICES, message } from './lib/ring';
import { requirePerson } from './lib/viewer';
import type { PushKeys } from './lib/webPush';
import { isPushAddress, newPushKeys, push } from './lib/webPush';

const MAX_NAME = 40;
const RETRY_MS = 60_000;
const HELLO_MS = 10 * 60_000;

const pushKeys = { publicKey: v.string(), privateKey: v.string() };

async function deviceAt(ctx: QueryCtx, endpoint: string) {
  return await ctx.db
    .query('devices')
    .withIndex('by_endpoint', (q) => q.eq('endpoint', endpoint))
    .unique();
}

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const devices = await devicesOf(ctx, (await requirePerson(ctx))._id);
    return {
      saysMore: devices.some((device) => device.saysMore),
      devices: devices.map(({ endpoint, name, _creationTime }) => ({ endpoint, name, since: _creationTime })),
    };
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

export const add = mutation({
  args: { endpoint: v.string(), p256dh: v.string(), auth: v.string(), name: v.string() },
  handler: async (ctx, { name, ...address }) => {
    const person = await requirePerson(ctx);
    if (!isPushAddress(address)) refuse('This browser can’t get messages. Try Chrome, Edge, Firefox or Safari.');
    const known = await deviceAt(ctx, address.endpoint);
    if (known) await ctx.db.delete('devices', known._id);
    const others = await devicesOf(ctx, person._id);
    if (others.length === MAX_DEVICES) refuse('You already get messages on 10 devices. Stop one of them first.');
    const deviceId = await ctx.db.insert('devices', {
      ...address,
      personId: person._id,
      name: name.trim().slice(0, MAX_NAME) || 'A browser',
      saysMore: others.some((device) => device.saysMore),
    });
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
  args: { saysMore: v.boolean() },
  handler: async (ctx, { saysMore }) => {
    const devices = await devicesOf(ctx, (await requirePerson(ctx))._id);
    for (const { _id } of devices) await ctx.db.patch('devices', _id, { saysMore });
  },
});

export const remove = mutation({
  args: { endpoint: v.string() },
  handler: async (ctx, { endpoint }) => {
    const person = await requirePerson(ctx);
    const device = await deviceAt(ctx, endpoint);
    if (device?.personId === person._id) await ctx.db.delete('devices', device._id);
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
