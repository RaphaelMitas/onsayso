import { ConvexError, v } from 'convex/values';
import { internal } from './_generated/api';
import { action, env, internalMutation, internalQuery } from './_generated/server';
import type { ActionCtx } from './_generated/server';
import { refuse } from './lib/refuse';
import { loadSettings } from './lib/settings';

type Profile = { email: string; name: string };

export const known = internalQuery({
  args: { subject: v.string() },
  handler: async (ctx, { subject }) => {
    const person = await ctx.db
      .query('people')
      .withIndex('by_subject', (q) => q.eq('subject', subject))
      .unique();
    return person && { id: person._id, status: person.status };
  },
});

export const admit = internalMutation({
  args: { subject: v.string(), email: v.string(), name: v.string() },
  handler: async (ctx, { subject, name, ...args }) => {
    const email = args.email.toLowerCase();
    const isAdmin = email === env.ADMIN_EMAIL?.toLowerCase();
    const existing = await ctx.db
      .query('people')
      .withIndex('by_email', (q) => q.eq('email', email))
      .unique();
    if (existing) {
      if (existing.subject && existing.subject !== subject) refuse('This email already belongs to another account.');
      if (existing.status === 'suspended') refuse('Your access is paused. Ask an admin.');
      await ctx.db.patch('people', existing._id, { subject, isAdmin: existing.isAdmin || isAdmin });
      return existing._id;
    }
    const { emailDomains } = await loadSettings(ctx);
    const domain = email.split('@').at(-1) ?? '';
    if (!isAdmin && !emailDomains.includes(domain)) refuse('Your email is not part of this company. Ask an admin.');
    return await ctx.db.insert('people', { subject, email, name, isAdmin, status: 'active' });
  },
});

async function profileFromWorkOS(userId: string): Promise<Profile> {
  if (!env.WORKOS_API_KEY) refuse('WORKOS_API_KEY is missing on the Convex deployment.');
  const response = await fetch(`https://api.workos.com/user_management/users/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${env.WORKOS_API_KEY}` },
  });
  if (!response.ok) refuse('Could not load your profile from WorkOS.');
  const user: { email: string; email_verified: boolean; first_name: string | null; last_name: string | null } =
    await response.json();
  if (!user.email_verified) refuse('Confirm your email address first, then sign in again.');
  return { email: user.email, name: [user.first_name, user.last_name].filter(Boolean).join(' ') || user.email };
}

export async function admitUser(ctx: ActionCtx, userId: string) {
  const person = await ctx.runQuery(internal.session.known, { subject: userId });
  if (person?.status === 'active') return person.id;
  if (person) refuse('Your access is paused. Ask an admin.');
  return await ctx.runMutation(internal.session.admit, { subject: userId, ...(await profileFromWorkOS(userId)) });
}

export const signIn = action({
  args: {},
  handler: async (ctx): Promise<{ problem: string | null }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return { problem: 'Sign in first.' };
    try {
      await admitUser(ctx, identity.subject);
      return { problem: null };
    } catch (error) {
      if (error instanceof ConvexError) return { problem: String(error.data) };
      throw error;
    }
  },
});
