import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { internalAction, internalMutation } from './_generated/server';
import { grantsFor } from './lib/access';
import { levelWords } from './lib/describe';
import type { Mail } from './lib/email';
import { mail, sendMails } from './lib/email';
import { nameOf } from './lib/present';
import { activeAdmins, decidingOwner } from './lib/viewer';
import { actionsOf } from './tools';

const DAY = 24 * 60 * 60 * 1000;
const MAX_REMINDERS = 5;
const MAX_AT_ONCE = 50;
const MAX_RECIPIENTS = 50;

const firstName = (name: string) => name.trim().split(/\s+/)[0];

export const deliver = internalAction({
  args: { mails: v.array(mail) },
  handler: async (_, { mails }) => await sendMails(mails),
});

async function send(ctx: MutationCtx, mails: Mail[]) {
  if (mails.length > 0) await ctx.scheduler.runAfter(0, internal.notify.deliver, { mails });
}

async function loadRequest(ctx: QueryCtx, requestId: Id<'requests'>) {
  const request = await ctx.db.get('requests', requestId);
  const person = request && (await ctx.db.get('people', request.personId));
  const tool = request && (await ctx.db.get('tools', request.toolId));
  return request && person && tool ? { request, person, tool } : null;
}

async function loadWaiting(ctx: QueryCtx, requestId: Id<'requests'>) {
  const found = await loadRequest(ctx, requestId);
  if (!found) return null;
  const { request, person, tool } = found;
  const admins = (await activeAdmins(ctx)).filter((admin) => admin._id !== person._id && admin._id !== tool.ownerId);
  return {
    ...found,
    owner: await decidingOwner(ctx, request, tool),
    admins: admins.map((admin) => admin.email).slice(0, MAX_RECIPIENTS),
  };
}

async function wish(ctx: QueryCtx, { request, tool }: { request: Doc<'requests'>; tool: Doc<'tools'> }) {
  const changes = (await actionsOf(ctx, tool._id)).filter((action) => action.enabled && action.level === 'change');
  if (request.level !== 'change' || changes.length !== 1) return `use ${tool.name}`;
  const { title } = changes[0];
  return `${title.replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase())} in ${tool.name}`;
}

function reasonOf({ agent, reason }: Doc<'requests'>) {
  return { label: agent ? `Reason, written by ${agent}:` : 'Reason:', text: reason };
}

function reviewButton(request: Doc<'requests'>) {
  return { label: 'Review request', path: `/requests/${request._id}` };
}

export async function requestMade(ctx: MutationCtx, requestId: Id<'requests'>) {
  const waiting = await loadWaiting(ctx, requestId);
  if (!waiting) return;
  const { request, person, owner, admins } = waiting;
  const to = owner ? [owner.email] : admins;
  if (to.length === 0) return;
  const wanted = await wish(ctx, waiting);
  await send(ctx, [
    {
      to,
      subject: `${firstName(person.name)} wants to ${wanted}`,
      lines: [
        `${person.name} wants to ${wanted}.`,
        `This would let ${firstName(person.name)} ${levelWords[request.level]}.`,
      ],
      quote: reasonOf(request),
      button: reviewButton(request),
    },
  ]);
}

export async function requestDecided(ctx: MutationCtx, requestId: Id<'requests'>) {
  const found = await loadRequest(ctx, requestId);
  if (found?.person.status !== 'active' || found.request.decidedBy === found.person._id) return;
  const { request, person, tool } = found;
  const decider = firstName((await nameOf(ctx, request.decidedBy)) ?? 'Someone');
  if (request.status === 'approved') {
    const opened = `${decider} opened ${tool.name}`;
    const next = request.agent
      ? ` If ${request.agent} is still waiting, it carries on by itself. If it has stopped, tell it: go on.`
      : '';
    const ownAccount = `You also need your own account in ${tool.name}. You can connect it on the tool page.`;
    await send(ctx, [
      {
        to: [person.email],
        subject: opened,
        lines: [
          `${opened}.${next}`,
          `You can now ${levelWords[request.openedLevel ?? request.level]}.`,
          ...(tool.account === 'personal' ? [ownAccount] : []),
        ],
        button: { label: `See ${tool.name}`, path: `/tools/${tool.slug}` },
      },
    ]);
    return;
  }
  const declined = `${decider} did not open ${tool.name}`;
  await send(ctx, [
    {
      to: [person.email],
      subject: declined,
      lines: [`${declined}.`],
      quote: { label: `${decider} wrote:`, text: request.note ?? '' },
      button: { label: 'See your request', path: `/requests/${request._id}` },
    },
  ]);
}

export async function selfGain(
  ctx: MutationCtx,
  { actor, toolId, detail }: { actor: Doc<'people'>; toolId: Id<'tools'>; detail: string },
) {
  const tool = await ctx.db.get('tools', toolId);
  const owner = tool && (await ctx.db.get('people', tool.ownerId));
  if (!tool || owner?.status !== 'active' || owner._id === actor._id) return;
  await send(ctx, [
    {
      to: [owner.email],
      subject: `${firstName(actor.name)} opened ${tool.name} for themselves`,
      lines: [`This is about ${tool.name}, which you own.`, `${detail}.`],
      button: { label: 'See who can use it', path: `/tools/${tool.slug}?tab=people` },
    },
  ]);
}

export async function groupGrew(
  ctx: MutationCtx,
  args: { group: Doc<'groups'>; actor: Doc<'people'>; added: string; ownerIds: Id<'people'>[] },
) {
  const { group, actor, added, ownerIds } = args;
  const grants = await grantsFor(ctx, { type: 'group', id: group._id });
  const opened = await Promise.all(
    grants.map(async ({ toolId, level }) => {
      const tool = await ctx.db.get('tools', toolId);
      return tool ? [{ ownerId: tool.ownerId, line: `${tool.name}: ${levelWords[level]}` }] : [];
    }),
  );
  const mails = ownerIds.map(async (ownerId) => {
    const owner = await ctx.db.get('people', ownerId);
    if (owner?.status !== 'active') return [];
    const tools = opened.flat().filter((tool) => tool.ownerId === ownerId);
    return [
      {
        to: [owner.email],
        subject: `${firstName(actor.name)} added ${added} to ${group.name}`,
        lines: [`${actor.name} added ${added} to ${group.name}. The group opens these tools of yours:`],
        quote: { label: '', text: tools.map((tool) => tool.line).join('\n') },
        button: { label: 'See the group', path: `/groups/${group._id}` },
      },
    ];
  });
  await send(ctx, (await Promise.all(mails)).flat());
}

export function oneWorkingDayBefore(now: number) {
  const isWeekend = (time: number) => [0, 6].includes(new Date(time).getUTCDay());
  if (isWeekend(now)) return null;
  return isWeekend(now - DAY) ? now - 3 * DAY : now - DAY;
}

export const escalate = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = oneWorkingDayBefore(Date.now());
    if (cutoff === null) return;
    const overdue = await ctx.db
      .query('requests')
      .withIndex('by_status', (q) => q.eq('status', 'waiting').eq('escalated', false).lt('_creationTime', cutoff))
      .take(MAX_AT_ONCE);
    const stillWaiting = await ctx.db
      .query('requests')
      .withIndex('by_reminder', (q) => q.eq('status', 'waiting').gt('remindedAt', undefined).lte('remindedAt', cutoff))
      .take(MAX_AT_ONCE);
    for (const { _id: requestId, reminders: sent = 0 } of [...overdue, ...stillWaiting]) {
      const reminders = sent + 1;
      const remindedAt = reminders < MAX_REMINDERS ? Date.now() : undefined;
      await ctx.db.patch('requests', requestId, { escalated: true, reminders, remindedAt });
      await requestOverdue(ctx, requestId);
    }
  },
});

async function requestOverdue(ctx: MutationCtx, requestId: Id<'requests'>) {
  const waiting = await loadWaiting(ctx, requestId);
  if (waiting?.person.status !== 'active') return;
  const { request, person, tool, owner, admins } = waiting;
  const message = {
    subject: `${firstName(person.name)} is still waiting for ${tool.name}`,
    quote: reasonOf(request),
    button: reviewButton(request),
  };
  const days = request.reminders === 1 ? 'a working day' : `${request.reminders} working days`;
  const asked = `${person.name} wants to ${await wish(ctx, waiting)} and has waited for more than ${days}.`;
  const silent = `${(await nameOf(ctx, tool.ownerId)) ?? ''} has not answered yet. As an admin you can decide too.`;
  await send(ctx, [
    ...(owner ? [{ ...message, to: [owner.email], lines: [asked] }] : []),
    ...(admins.length > 0 ? [{ ...message, to: admins, lines: [asked, silent] }] : []),
  ]);
}
