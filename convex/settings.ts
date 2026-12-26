import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { env, mutation, query } from './_generated/server';
import { dayCount, settingsChanges } from './lib/changeWords';
import { sendsMail } from './lib/email';
import { namedGuardian, reasonFrom, waitingSearches, waitingViews } from './lib/guardian';
import { pauseOf } from './lib/pause';
import { nameOf } from './lib/present';
import { refuse } from './lib/refuse';
import type { Settings } from './lib/settings';
import { loadSettings, saveSettings } from './lib/settings';
import { ownersAndAdmins, tell } from './lib/tell';
import { activeAdmins, log, requireAdmin, requirePerson } from './lib/viewer';
import { isPublicDemo } from './lib/publicDemo';
import { usageVisibility } from './schema';

const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const RETENTION_DAYS = { min: 1, max: 365 };
export const CUT_NOTICE_DAYS = 7;
const DAY = 24 * 60 * 60_000;

export const company = query({
  args: {},
  handler: async (ctx) => {
    const settings = await loadSettings(ctx);
    return {
      name: settings.companyName,
      setupDone: settings.setupDone,
      isDemo: env.DEMO_JWKS !== undefined,
      isPublicDemo: isPublicDemo(),
      sendsMail: sendsMail(),
    };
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
      retentionCut: settings.retentionCut ?? null,
      usageVisibility: settings.usageVisibility,
      usesComposio: env.COMPOSIO_API_KEY !== undefined,
      sendsEmail: sendsMail(),
      admins: (await activeAdmins(ctx)).map((admin) => admin.name),
      guardian: await nameOf(ctx, settings.recordGuardianId),
    };
  },
});

export const notices = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const { directoryAlertedAt, directoryFailingSince, recordGuardianId, guardianEnd } = await loadSettings(ctx);
    const isGuardian = recordGuardianId === person._id;
    return {
      paused: await pauseOf(ctx),
      directoryFailingSince:
        person.isAdmin && directoryAlertedAt !== undefined ? (directoryFailingSince ?? directoryAlertedAt) : null,
      toAgree: isGuardian
        ? (await waitingViews(ctx)).length + (await waitingSearches(ctx)).length + (guardianEnd ? 1 : 0)
        : 0,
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
    const guardian = await namedGuardian(ctx);
    return {
      ...settings,
      guardian: guardian && {
        id: guardian._id,
        name: guardian.name,
        isActive: guardian.status === 'active',
        endAskedBy: await nameOf(ctx, settings.guardianEnd?.by),
      },
      connected: {
        composio: env.COMPOSIO_API_KEY !== undefined,
        email: sendsMail(),
        directory: directoryState(settings),
        agentSignIn: env.AUTHKIT_DOMAIN !== undefined,
      },
    };
  },
});

async function logAll(ctx: MutationCtx, admin: Doc<'people'>, details: string[]) {
  for (const detail of details) await log(ctx, { kind: 'settings.changed', actorId: admin._id, detail });
}

export const update = mutation({
  args: {
    companyName: v.optional(v.string()),
    emailDomains: v.optional(v.array(v.string())),
    usageVisibility: v.optional(usageVisibility),
    retentionDays: v.optional(v.number()),
    setupDone: v.optional(v.boolean()),
  },
  handler: async (ctx, { retentionDays, ...args }) => {
    const admin = await requireAdmin(ctx);
    const before = await loadSettings(ctx);
    const change: Partial<Settings> = { ...args };
    if (args.companyName !== undefined) {
      change.companyName = args.companyName.trim() || refuse('Enter a company name.');
    }
    if (args.emailDomains !== undefined) {
      change.emailDomains = [
        ...new Set(args.emailDomains.map((domain) => domain.trim().replace(/^@/, '').toLowerCase())),
      ];
      const wrong = change.emailDomains.find((domain) => !DOMAIN.test(domain));
      if (wrong !== undefined) refuse(`"${wrong}" is not an email domain. Use something like company.com.`);
    }
    if (retentionDays !== undefined && retentionDays >= before.retentionDays) change.retentionDays = retentionDays;
    if (retentionDays !== undefined) {
      const { min, max } = RETENTION_DAYS;
      if (!Number.isInteger(retentionDays) || retentionDays < min || retentionDays > max) {
        refuse(`Choose between ${min} and ${max} days.`);
      }
      change.retentionCut =
        retentionDays < before.retentionDays
          ? { days: retentionDays, at: Date.now() + CUT_NOTICE_DAYS * DAY }
          : undefined;
    }
    await saveSettings(ctx, change);
    const { retentionCut: cut } = change;
    const { retentionCut: cutBefore } = before;
    await logAll(ctx, admin, [
      ...settingsChanges(before, change),
      ...(cut
        ? [
            `Activity is kept: ${dayCount(before.retentionDays)}, in ${CUT_NOTICE_DAYS} days only ${dayCount(cut.days)}. It can be undone until then`,
          ]
        : []),
      ...(cutBefore && retentionDays !== undefined && !cut
        ? [`Activity is no longer going to be cut to ${dayCount(cutBefore.days)}`]
        : []),
      ...(args.setupDone && !before.setupDone ? ['Finished the setup'] : []),
    ]);
  },
});

export const pauseAgents = mutation({
  args: { reason: v.string() },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    const reason = reasonFrom(args.reason, 'Say why, so everyone knows what is going on.');
    const { agentsPaused, companyName } = await loadSettings(ctx);
    if (agentsPaused) return;
    await saveSettings(ctx, { agentsPaused: { by: admin._id, at: Date.now(), reason } });
    await log(ctx, { kind: 'agents.paused', actorId: admin._id, detail: `Paused all AI apps: ${reason}` });
    await tell(ctx, await ownersAndAdmins(ctx), {
      subject: `All AI apps are paused at ${companyName}`,
      lines: [
        `${admin.name} paused all AI apps. No AI app can use any tool until an admin resumes it.`,
        'The tools still work in the browser.',
      ],
      quote: { label: 'Reason:', text: reason },
      button: { label: 'Open the app', path: '/' },
    });
  },
});

export const resumeAgents = mutation({
  args: {},
  handler: async (ctx) => {
    const admin = await requireAdmin(ctx);
    const { agentsPaused, companyName } = await loadSettings(ctx);
    if (!agentsPaused) return;
    await saveSettings(ctx, { agentsPaused: undefined });
    await log(ctx, { kind: 'agents.resumed', actorId: admin._id, detail: 'Let all AI apps work again' });
    await tell(ctx, await ownersAndAdmins(ctx), {
      subject: `AI apps work again at ${companyName}`,
      lines: [`${admin.name} let all AI apps work again. Everyone has the same access as before.`],
      button: { label: 'Open the app', path: '/' },
    });
  },
});

export const nameGuardian = mutation({
  args: { personId: v.id('people') },
  handler: async (ctx, { personId }) => {
    const admin = await requireAdmin(ctx);
    const current = await namedGuardian(ctx);
    if (current?.status === 'active') refuse(`${current.name} has to agree before this can change.`);
    if (personId === admin._id) refuse('Choose someone else. The point is that nobody looks alone.');
    const person = await ctx.db.get('people', personId);
    if (person?.status !== 'active') refuse('Choose someone who is active.');
    await saveSettings(ctx, { recordGuardianId: personId, guardianEnd: undefined });
    const instead = current ? ` instead of ${current.name}, who is not active any more` : '';
    const detail = `${person.name} now has to agree before anyone opens a record${instead}`;
    await log(ctx, { kind: 'settings.changed', actorId: admin._id, personId, detail });
    await tell(ctx, [person, ...(await activeAdmins(ctx))], {
      subject: `${person.name} agrees before anyone opens a record`,
      lines: [
        `${admin.name} set this up. From now on nobody can look into what a person did without the yes of ${person.name}.`,
        `Only ${person.name} can agree to end this.`,
      ],
      button: { label: 'See what we store', path: '/what-we-store' },
    });
  },
});

export const askToEndGuardian = mutation({
  args: {},
  handler: async (ctx) => {
    const admin = await requireAdmin(ctx);
    const guardian = await namedGuardian(ctx);
    if (guardian?.status !== 'active') refuse('There is nobody who could agree to this. Name someone else first.');
    if (guardian._id === admin._id) refuse('Another admin has to ask for this, and you agree.');
    await saveSettings(ctx, { guardianEnd: { by: admin._id, at: Date.now() } });
    const detail = `Asked ${guardian.name} to end the rule that a second person agrees`;
    await log(ctx, { kind: 'record.asked', actorId: admin._id, detail });
    await tell(ctx, [guardian], {
      subject: `${admin.name} needs your agreement`,
      lines: [`${admin.name} wants to end the rule that you agree before anyone opens a record.`],
      button: { label: 'See what it is about', path: '/agree' },
    });
  },
});
