import { v } from 'convex/values';
import { env, mutation, query } from './_generated/server';
import { refuse } from './lib/refuse';
import type { Settings } from './lib/settings';
import { loadSettings, saveSettings } from './lib/settings';
import { log, requireAdmin, requirePerson } from './lib/viewer';
import { usageVisibility } from './schema';

const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const RETENTION_DAYS = { min: 1, max: 365 };

export const company = query({
  args: {},
  handler: async (ctx) => {
    const settings = await loadSettings(ctx);
    return { name: settings.companyName, setupDone: settings.setupDone, isDemo: env.DEMO_JWKS !== undefined };
  },
});

export const whatWeStore = query({
  args: {},
  handler: async (ctx) => {
    await requirePerson(ctx);
    const settings = await loadSettings(ctx);
    return {
      companyName: settings.companyName,
      retentionDays: settings.retentionDays,
      usageVisibility: settings.usageVisibility,
      usesComposio: env.COMPOSIO_API_KEY !== undefined,
      sendsEmail: env.RESEND_API_KEY !== undefined && env.EMAIL_FROM !== undefined,
    };
  },
});

function directoryState({ directoryError, directorySyncedAt }: Settings): 'none' | 'sample' | 'connected' | 'problem' {
  if (env.DEMO_JWKS) return 'sample';
  if (directoryError !== undefined) return 'problem';
  return directorySyncedAt === undefined ? 'none' : 'connected';
}

export const get = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const settings = await loadSettings(ctx);
    return {
      ...settings,
      connected: {
        composio: env.COMPOSIO_API_KEY !== undefined,
        email: env.RESEND_API_KEY !== undefined && env.EMAIL_FROM !== undefined,
        directory: directoryState(settings),
        agentSignIn: env.AUTHKIT_DOMAIN !== undefined,
      },
    };
  },
});

export const update = mutation({
  args: {
    companyName: v.optional(v.string()),
    emailDomains: v.optional(v.array(v.string())),
    usageVisibility: v.optional(usageVisibility),
    retentionDays: v.optional(v.number()),
    setupDone: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const change = { ...args };
    if (args.companyName !== undefined) {
      change.companyName = args.companyName.trim();
      if (!change.companyName) refuse('Enter a company name.');
    }
    if (args.emailDomains !== undefined) {
      change.emailDomains = [
        ...new Set(args.emailDomains.map((domain) => domain.trim().replace(/^@/, '').toLowerCase())),
      ];
      const wrong = change.emailDomains.find((domain) => !DOMAIN.test(domain));
      if (wrong !== undefined) refuse(`"${wrong}" is not an email domain. Use something like company.com.`);
    }
    if (args.retentionDays !== undefined) {
      const { min, max } = RETENTION_DAYS;
      if (!Number.isInteger(args.retentionDays) || args.retentionDays < min || args.retentionDays > max) {
        refuse(`Choose between ${min} and ${max} days.`);
      }
    }
    await saveSettings(ctx, change);
    await log(ctx, { kind: 'settings.changed', actorId: admin._id, detail: Object.keys(args).join(', ') });
  },
});
