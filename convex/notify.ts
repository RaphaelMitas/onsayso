import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { QueryCtx } from './_generated/server';
import { internalAction, internalMutation, internalQuery } from './_generated/server';
import { grantsFor } from './lib/access';
import { levelWords } from './lib/describe';
import type { Mail } from './lib/email';
import { sendMails } from './lib/email';
import { nameOf } from './lib/present';
import { activeAdmins } from './lib/viewer';
import { actionsOf } from './tools';

const DAY = 24 * 60 * 60 * 1000;
const MAX_REMINDERS = 50;
const MAX_RECIPIENTS = 50;

const aboutRequest = { requestId: v.id('requests') };
const aboutGroup = {
  groupId: v.id('groups'),
  actorId: v.id('people'),
  added: v.string(),
  ownerIds: v.array(v.id('people')),
};

const firstName = (name: string) => name.trim().split(/\s+/)[0];

async function loadRequest(ctx: QueryCtx, requestId: Id<'requests'>) {
  const request = await ctx.db.get('requests', requestId);
  const person = request && (await ctx.db.get('people', request.personId));
  const tool = request && (await ctx.db.get('tools', request.toolId));
  return request && person && tool ? { request, person, tool } : null;
}

async function loadWaiting(ctx: QueryCtx, requestId: Id<'requests'>) {
  const found = await loadRequest(ctx, requestId);
  if (found?.request.status !== 'waiting') return null;
  const { person, tool } = found;
  const owner = await ctx.db.get('people', tool.ownerId);
  const admins = (await activeAdmins(ctx)).filter((admin) => admin._id !== person._id && admin._id !== tool.ownerId);
  return {
    ...found,
    owner: owner?.status === 'active' && owner._id !== person._id ? owner : null,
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

export const requestMadeMails = internalQuery({
  args: aboutRequest,
  handler: async (ctx, { requestId }): Promise<Mail[]> => {
    const waiting = await loadWaiting(ctx, requestId);
    if (!waiting) return [];
    const { request, person, owner, admins } = waiting;
    const to = owner ? [owner.email] : admins;
    if (to.length === 0) return [];
    const wanted = await wish(ctx, waiting);
    return [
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
    ];
  },
});

export const requestMade = internalAction({
  args: aboutRequest,
  handler: async (ctx, args): Promise<void> => {
    await sendMails(await ctx.runQuery(internal.notify.requestMadeMails, args));
  },
});

export const requestDecidedMails = internalQuery({
  args: aboutRequest,
  handler: async (ctx, { requestId }): Promise<Mail[]> => {
    const found = await loadRequest(ctx, requestId);
    if (found?.person.status !== 'active' || found.request.decidedBy === found.person._id) return [];
    const { request, person, tool } = found;
    const decider = firstName((await nameOf(ctx, request.decidedBy)) ?? 'Someone');
    if (request.status === 'approved') {
      const opened = `${decider} opened ${tool.name}`;
      const next = request.agent ? ` Go back to ${request.agent} and say: try again.` : '';
      const ownAccount = `You also need your own account in ${tool.name}. You can connect it on the tool page.`;
      return [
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
      ];
    }
    if (request.status !== 'declined') return [];
    const declined = `${decider} did not open ${tool.name}`;
    return [
      {
        to: [person.email],
        subject: declined,
        lines: [`${declined}.`],
        quote: { label: `${decider} wrote:`, text: request.note ?? '' },
        button: { label: 'See your request', path: `/requests/${request._id}` },
      },
    ];
  },
});

export const requestDecided = internalAction({
  args: aboutRequest,
  handler: async (ctx, args): Promise<void> => {
    await sendMails(await ctx.runQuery(internal.notify.requestDecidedMails, args));
  },
});

export const groupGrewMails = internalQuery({
  args: aboutGroup,
  handler: async (ctx, { groupId, actorId, added, ownerIds }): Promise<Mail[]> => {
    const group = await ctx.db.get('groups', groupId);
    if (group?.status !== 'active') return [];
    const actor = (await nameOf(ctx, actorId)) ?? '';
    const opened = await Promise.all(
      (await grantsFor(ctx, { type: 'group', id: groupId })).map(async ({ toolId, level }) => {
        const tool = await ctx.db.get('tools', toolId);
        return tool?.status === 'active' ? [{ ownerId: tool.ownerId, line: `${tool.name}: ${levelWords[level]}` }] : [];
      }),
    );
    const mails = ownerIds.map(async (ownerId) => {
      const owner = await ctx.db.get('people', ownerId);
      const tools = opened.flat().filter((tool) => tool.ownerId === ownerId);
      if (owner?.status !== 'active' || tools.length === 0) return [];
      return [
        {
          to: [owner.email],
          subject: `${firstName(actor)} added ${added} to ${group.name}`,
          lines: [`${actor} added ${added} to ${group.name}. The group opens these tools of yours:`],
          quote: { label: '', text: tools.map((tool) => tool.line).join('\n') },
          button: { label: 'See the group', path: `/groups/${groupId}` },
        },
      ];
    });
    return (await Promise.all(mails)).flat();
  },
});

export const groupGrew = internalAction({
  args: aboutGroup,
  handler: async (ctx, args): Promise<void> => {
    await sendMails(await ctx.runQuery(internal.notify.groupGrewMails, args));
  },
});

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
      .take(MAX_REMINDERS);
    for (const { _id: requestId } of overdue) {
      await ctx.db.patch('requests', requestId, { escalated: true });
      await ctx.scheduler.runAfter(0, internal.notify.requestOverdue, { requestId });
    }
  },
});

export const requestOverdueMails = internalQuery({
  args: aboutRequest,
  handler: async (ctx, { requestId }): Promise<Mail[]> => {
    const waiting = await loadWaiting(ctx, requestId);
    if (!waiting) return [];
    const { request, person, tool, owner, admins } = waiting;
    const mail = {
      subject: `${firstName(person.name)} is still waiting for ${tool.name}`,
      quote: reasonOf(request),
      button: reviewButton(request),
    };
    const asked = `${person.name} wants to ${await wish(ctx, waiting)} and has waited for more than a working day.`;
    const silent = `${(await nameOf(ctx, tool.ownerId)) ?? ''} has not answered yet. As an admin you can decide too.`;
    return [
      ...(owner ? [{ ...mail, to: [owner.email], lines: [asked] }] : []),
      ...(admins.length > 0 ? [{ ...mail, to: admins, lines: [asked, silent] }] : []),
    ];
  },
});

export const requestOverdue = internalAction({
  args: aboutRequest,
  handler: async (ctx, args): Promise<void> => {
    await sendMails(await ctx.runQuery(internal.notify.requestOverdueMails, args));
  },
});
