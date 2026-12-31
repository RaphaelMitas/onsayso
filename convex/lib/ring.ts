import type { Infer } from 'convex/values';
import { v } from 'convex/values';
import { internal } from '../_generated/api';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';

export const about = v.union(
  v.object({
    type: v.literal('request'),
    requestId: v.id('requests'),
    moment: v.union(v.literal('new'), v.literal('answer'), v.literal('question'), v.literal('decided')),
    decidedAt: v.optional(v.number()),
  }),
  v.object({ type: v.literal('overdue'), since: v.number() }),
  v.object({ type: v.literal('check'), checkId: v.id('checks') }),
  v.object({
    type: v.literal('device'),
    deviceId: v.id('devices'),
    change: v.union(v.literal('added'), v.literal('stopped'), v.literal('changed')),
  }),
);

export type About = Infer<typeof about>;
type Words = { title: string; text: string };
export type News = { quiet: Words; full: Words; path: string };

export const MAX_DEVICES = 10;
const MAX_KEPT = 100;
const DAY = 24 * 60 * 60_000;

export async function devicesOf(ctx: QueryCtx, personId: Id<'people'>) {
  return await ctx.db
    .query('devices')
    .withIndex('by_person', (q) => q.eq('personId', personId).eq('isStopped', false))
    .take(MAX_DEVICES);
}

export async function ring(
  ctx: MutationCtx,
  people: Doc<'people'>[],
  news: About,
  { lastsMs = DAY, afterMs = 0 }: { lastsMs?: number; afterMs?: number } = {},
) {
  const until = Date.now() + lastsMs;
  for (const { _id: personId } of people) {
    if ((await devicesOf(ctx, personId)).length === 0) continue;
    await ctx.scheduler.runAfter(afterMs, internal.devices.send, { personId, about: news, until });
  }
}

export async function forgetDevices(ctx: MutationCtx, personId: Id<'people'>) {
  const devices = await ctx.db
    .query('devices')
    .withIndex('by_person', (q) => q.eq('personId', personId))
    .take(MAX_KEPT);
  for (const { _id } of devices) await ctx.db.delete('devices', _id);
}
