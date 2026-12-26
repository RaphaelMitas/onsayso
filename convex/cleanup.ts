import { internal } from './_generated/api';
import type { MutationCtx } from './_generated/server';
import { internalMutation } from './_generated/server';
import { changed, dayCount } from './lib/changeWords';
import { dropSeen } from './lib/connectedApps';
import { loadSettings, saveSettings } from './lib/settings';
import { monthOf } from './lib/usage';
import { log } from './lib/viewer';

const BATCH = 200;
const DAY = 24 * 60 * 60_000;
const ASK_DAYS = 7;

async function retentionNow(ctx: MutationCtx, now: number) {
  const { retentionDays, retentionCut } = await loadSettings(ctx);
  if (!retentionCut || retentionCut.at > now) return retentionDays;
  await saveSettings(ctx, { retentionDays: retentionCut.days, retentionCut: undefined });
  const [detail] = changed('Activity is kept', dayCount(retentionDays), dayCount(retentionCut.days));
  if (detail) await log(ctx, { kind: 'settings.changed', detail: `${detail}, as announced` });
  return retentionCut.days;
}

export const daily = internalMutation({
  args: {},
  handler: async (ctx): Promise<void> => {
    const now = Date.now();
    const retentionDays = await retentionNow(ctx, now);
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
    const agentsSeen = await ctx.db
      .query('agentsSeen')
      .withIndex('by_stop', (q) => q.eq('stoppedAt', undefined).lt('lastUsedAt', now - retentionDays * DAY))
      .take(BATCH);
    const oldViews = await ctx.db
      .query('recordViews')
      .withIndex('by_status', (q) => q.eq('status', 'waiting').lt('_creationTime', now - ASK_DAYS * DAY))
      .take(BATCH);
    const oldSearches = await ctx.db
      .query('toolSearches')
      .withIndex('by_status', (q) => q.eq('status', 'waiting').lt('_creationTime', now - ASK_DAYS * DAY))
      .take(BATCH);
    for (const row of agentsSeen) await dropSeen(ctx, row);
    for (const { _id } of oldViews) await ctx.db.delete('recordViews', _id);
    for (const { _id } of oldSearches) await ctx.db.delete('toolSearches', _id);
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
    if ([calls, checks, tickets, jobs, usageSeen, agentsSeen, monthSeen].some((rows) => rows.length === BATCH)) {
      await ctx.scheduler.runAfter(0, internal.cleanup.daily, {});
    }
  },
});
