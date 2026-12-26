import { internal } from './_generated/api';
import { internalMutation } from './_generated/server';
import { loadSettings } from './lib/settings';
import { monthOf } from './lib/usage';

const BATCH = 200;
const DAY = 24 * 60 * 60_000;

export const daily = internalMutation({
  args: {},
  handler: async (ctx): Promise<void> => {
    const { retentionDays } = await loadSettings(ctx);
    const now = Date.now();
    const calls = await ctx.db
      .query('calls')
      .withIndex('by_creation_time', (q) => q.lt('_creationTime', now - retentionDays * DAY))
      .take(BATCH);
    const checks = await ctx.db
      .query('checks')
      .withIndex('by_creation_time', (q) => q.lt('_creationTime', now - DAY))
      .take(BATCH);
    const tickets = await ctx.db
      .query('tickets')
      .withIndex('by_creation_time', (q) => q.lt('_creationTime', now - DAY))
      .take(BATCH);
    const jobs = await ctx.db
      .query('jobs')
      .withIndex('by_creation_time', (q) => q.lt('_creationTime', now - DAY))
      .take(BATCH);
    const usageSeen = await ctx.db
      .query('usageSeen')
      .withIndex('by_month', (q) => q.lt('month', monthOf(now)))
      .take(BATCH);
    const monthSeen = await ctx.db
      .query('monthSeen')
      .withIndex('by_month', (q) => q.lt('month', monthOf(now)))
      .take(BATCH);
    for (const { _id } of calls) await ctx.db.delete('calls', _id);
    for (const { _id } of checks) await ctx.db.delete('checks', _id);
    for (const { _id } of tickets) await ctx.db.delete('tickets', _id);
    for (const { _id } of jobs) await ctx.db.delete('jobs', _id);
    for (const { _id } of usageSeen) await ctx.db.delete('usageSeen', _id);
    for (const { _id } of monthSeen) await ctx.db.delete('monthSeen', _id);
    if ([calls, checks, tickets, jobs, usageSeen, monthSeen].some((rows) => rows.length === BATCH)) {
      await ctx.scheduler.runAfter(0, internal.cleanup.daily, {});
    }
  },
});
