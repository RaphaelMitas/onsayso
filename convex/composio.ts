import { ConvexError, v } from 'convex/values';
import { z } from 'zod';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import type { ActionCtx } from './_generated/server';
import { internalAction, internalQuery } from './_generated/server';
import { cloudAccountOf } from './lib/cloudAccount';
import { callComposio, isConnected, KEY_REJECTED } from './lib/composioApi';
import { appLink } from './lib/links';
import type { Outcome } from './lib/outcome';
import { refuse } from './lib/refuse';

const MAX_TEXT = 50_000;
const MAX_PROBLEM = 300;
const NO_CLEAR_ANSWER = [0, 200, 408];

const details = z.record(z.string(), z.unknown());
const executed = z.object({ data: z.unknown(), error: z.string().nullish(), successful: z.boolean() });
const failed = z.object({ error: z.object({ message: z.string() }) });

type Run = { toolId: Id<'tools'>; personId: Id<'people'>; remoteName: string; input: string };

export const account = internalQuery({
  args: { toolId: v.id('tools'), personId: v.id('people') },
  handler: async (ctx, { toolId, personId }) => {
    const tool = (await ctx.db.get('tools', toolId)) ?? refuse('This tool no longer exists.');
    return await cloudAccountOf(ctx, tool, personId);
  },
});

function readInput(input: string) {
  try {
    return details.parse(JSON.parse(input));
  } catch {
    refuse('The details for this action could not be read.');
  }
}

function firstPlainLine(message: string | null | undefined) {
  const line = (message ?? '').trim().split('\n')[0].trim();
  const isTechnical = /^<|traceback|stack trace|exception|\bat \S+:\d+/i.test(line);
  return isTechnical ? '' : line.slice(0, MAX_PROBLEM);
}

function refuseWith(name: string, message: string | null | undefined): never {
  const line = firstPlainLine(message);
  refuse(line ? `${name} did not accept this: ${line}` : `${name} did not accept this.`);
}

function howToConnect({ name, slug, isShared }: { name: string; slug: string; isShared: boolean }) {
  const link = appLink(`/tools/${slug}`);
  return isShared
    ? `The shared ${name} account is not connected. The owner of ${name} can connect it at ${link}`
    : `Connect your ${name} account first, then try again: ${link}`;
}

async function execute(ctx: ActionCtx, { toolId, personId, remoteName, input }: Run) {
  const seat = await ctx.runQuery(internal.composio.account, { toolId, personId });
  const { account, name, toolkit, userId } = seat;
  if (account?.status !== 'active') refuse(howToConnect(seat));
  const { externalId } = account;
  const reply = await callComposio(`/tools/execute/${encodeURIComponent(remoteName)}`, executed, {
    method: 'POST',
    body: { user_id: userId, connected_account_id: externalId, arguments: readInput(input) },
  });
  if (reply.ok && reply.data.successful) {
    const text = JSON.stringify(reply.data.data ?? {}, null, 2);
    return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n(The rest was cut off.)` : text;
  }
  if (!reply.ok && reply.status === 401) refuse(KEY_REJECTED);
  if (!reply.ok && reply.status === 429) refuse(`${name} is busy. Try again in a minute.`);
  if (!reply.ok && (NO_CLEAR_ANSWER.includes(reply.status) || reply.status >= 500)) {
    refuse(`${name} did not give a clear answer. Check in ${name} whether it worked before trying again.`);
  }
  if (!(await isConnected({ externalId, userId, toolkit }).catch(() => true))) {
    const lost = { accountId: account.id, externalId, status: 'pending' as const };
    await ctx.runMutation(internal.cloud.setAccountStatus, lost);
    refuse(howToConnect(seat));
  }
  if (reply.ok) refuseWith(name, reply.data.error);
  refuseWith(name, failed.safeParse(reply.body).data?.error.message);
}

export const run = internalAction({
  args: { toolId: v.id('tools'), personId: v.id('people'), remoteName: v.string(), input: v.string() },
  handler: async (ctx, args): Promise<Outcome> => {
    try {
      return { ok: true, text: await execute(ctx, args) };
    } catch (error) {
      if (error instanceof ConvexError) return { ok: false, problem: String(error.data) };
      throw error;
    }
  },
});
