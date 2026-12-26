import { internal } from '../_generated/api';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { labelOf, readInput } from './input';
import { maskedInput } from './mask';
import { LOOK_UP_MS, passFrom } from './passes';
import { firstName } from './present';
import { forgetWords, isNamedIn } from './requestFacts';
import { log } from './viewer';

export type Use = { passId: Id<'passes'>; input: string };

export async function spendPass(ctx: MutationCtx, callId: Id<'calls'>, { passId, input }: Use) {
  const pass = await ctx.db.get('passes', passId);
  const person = pass && (await ctx.db.get('people', pass.personId));
  const tool = pass && (await ctx.db.get('tools', pass.toolId));
  const action = pass && (await ctx.db.get('actions', pass.actionId));
  if (!person || !tool || !action) return;
  const label = tool.logInputs ? labelOf(action, maskedInput(readInput(input))) : '';
  const isForAsker = tool.logInputs && isNamedIn(input, person);
  await ctx.db.patch('passes', passId, { usedAt: Date.now(), callId, label });
  if (isForAsker) await ctx.db.patch('requests', pass.requestId, { forAsker: true });
  await ctx.scheduler.runAfter(LOOK_UP_MS, internal.passes.forget, { passId });
  if (!tool.logInputs) await forgetWords(ctx, pass.requestId);
  const forWhom = isForAsker ? `. This is for ${firstName(person.name)} personally` : '';
  await log(ctx, {
    kind: 'pass.used',
    actorId: person._id,
    personId: person._id,
    toolId: tool._id,
    detail: `Used what was allowed once${label ? `: ${label}` : ''}${forWhom}`,
  });
}

export async function receiptOf(ctx: QueryCtx, { _id, openedOnce }: Doc<'requests'>) {
  const pass = openedOnce ? await passFrom(ctx, _id) : null;
  if (pass?.usedAt === undefined) return null;
  const call = pass.callId && (await ctx.db.get('calls', pass.callId));
  return {
    label: pass.label || null,
    status: call?.status ?? null,
  };
}
