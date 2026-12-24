import type { WithoutSystemFields } from 'convex/server';
import type { Doc } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';

export type Settings = WithoutSystemFields<Doc<'settings'>>;

export const defaultSettings: Settings = {
  companyName: 'Your company',
  emailDomains: [],
  usageVisibility: 'owners',
  retentionDays: 90,
  setupDone: false,
};

export async function loadSettings(ctx: QueryCtx) {
  return (await ctx.db.query('settings').first()) ?? defaultSettings;
}

export async function saveSettings(ctx: MutationCtx, change: Partial<Settings>) {
  const existing = await ctx.db.query('settings').first();
  if (existing) await ctx.db.patch('settings', existing._id, change);
  else await ctx.db.insert('settings', { ...defaultSettings, ...change });
}
