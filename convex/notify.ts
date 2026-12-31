import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { internal } from './_generated/api';
import { internalAction, internalMutation } from './_generated/server';
import { grantsFor } from './lib/access';
import { levelWords, plural } from './lib/describe';
import type { Mail } from './lib/email';
import { mail, sendMails } from './lib/email';
import { withoutLinks } from './lib/mask';
import { firstName, nameOf } from './lib/present';
import { awaitsAnswer, isForAsker, passOf, replacedLabel, writerOf } from './lib/requestFacts';
import type { AskOutcome } from './lib/requestNews';
import { goOnWords } from './lib/requestNews';
import { SCRIPTED_AGENT } from './lib/scriptedAgent';
import type { About, News } from './lib/ring';
import { ring } from './lib/ring';
import { otherAdmins, tell } from './lib/tell';
import { activeAdmins, canDecide, deciderOf } from './lib/viewer';
import type { WhileAway } from './lib/whileAway';
import { waitingChecks } from './checks';
import { actionsOf } from './tools';

const DAY = 24 * 60 * 60 * 1000;
const MAX_REMINDERS = 5;
const MAX_AT_ONCE = 50;
const MAX_LOOKED_AT = 1000;
const MAX_COUNTED = 500;
const AI_APP_TURN_MS = 8000;

const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

export const deliver = internalAction({
  args: { mails: v.array(mail) },
  handler: async (_, { mails }) => await sendMails(mails),
});

async function loadRequest(ctx: QueryCtx, requestId: Id<'requests'>) {
  const request = await ctx.db.get('requests', requestId);
  const person = request && (await ctx.db.get('people', request.personId));
  const tool = request && (await ctx.db.get('tools', request.toolId));
  return request && person && tool ? { request, person, tool } : null;
}

async function loadWaiting(ctx: QueryCtx, requestId: Id<'requests'>) {
  const found = await loadRequest(ctx, requestId);
  if (!found) return null;
  const decider = await deciderOf(ctx, found);
  const { person, tool } = found;
  const notAdmins = [person._id, tool.ownerId, ...(decider ? [decider.person._id] : [])];
  return { ...found, decider, admins: await otherAdmins(ctx, notAdmins) };
}

type Loaded = NonNullable<Awaited<ReturnType<typeof loadRequest>>>;

function wantedOnce({ request, tool }: Loaded) {
  if (!request.attempt || !tool.logInputs) return [];
  const before = replacedLabel(request);
  return [
    `${request.attempt.agent?.name ?? request.agent ?? 'The AI app'} wanted to: ${request.attempt.label}`,
    ...(before ? [`Before that it was: ${before}`] : []),
  ];
}

function forAsker({ request, person }: Loaded) {
  return isForAsker(request, person) ? [`Look closely: this is for ${firstName(person.name)} personally.`] : [];
}

async function wish(ctx: QueryCtx, { request, tool }: { request: Doc<'requests'>; tool: Doc<'tools'> }) {
  const changes = (await actionsOf(ctx, tool._id)).filter((action) => action.enabled && action.level === 'change');
  if (request.level !== 'change' || changes.length !== 1) return `use ${tool.name}`;
  const { title } = changes[0];
  return `${title.replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase())} in ${tool.name}`;
}

function reasonOf(request: Doc<'requests'>) {
  const writer = writerOf(request);
  return { label: writer ? `Reason, written by ${writer}:` : 'Reason:', text: request.reason };
}

function reviewButton(request: Doc<'requests'>) {
  return { label: 'Review request', path: `/requests/${request._id}` };
}

const news = {
  new: (name: string, _: string, wanted: string) => `${name} wants to ${wanted}`,
  more: (name: string, _: string, wanted: string) => `${name} now also wants to ${wanted}`,
  less: (name: string, tool: string) => `${name} now asks for less in ${tool}`,
  attempt: (name: string, tool: string) => `${name} changed the request for ${tool}`,
  reason: (name: string, tool: string) => `${name} added a reason for ${tool}`,
  answer: (name: string, tool: string) => `${name} answered your question about ${tool}`,
} satisfies Record<Exclude<AskOutcome, 'same'>, (name: string, tool: string, wanted: string) => string>;

async function titlesNow(
  ctx: QueryCtx,
  reader: Doc<'people'>,
  found: Loaded,
  { moment, decidedAt }: Extract<About, { type: 'request' }>,
): Promise<[quiet: string, full: string] | null> {
  const { request, person, tool } = found;
  if (moment === 'decided') {
    if (request.decidedAt === undefined || request.decidedAt !== decidedAt) return null;
    const isYes = request.status === 'approved';
    const newChecks = (await waitingChecks(ctx, person._id)).filter((check) => check._creationTime >= decidedAt);
    if ((isYes && newChecks.length > 0) || (await passOf(ctx, request)) === 'used') return null;
    const { by, subject } = await answerOf(ctx, found);
    return [`${by} said ${isYes ? 'yes' : 'no'}`, subject];
  }
  if (request.status !== 'waiting' || awaitsAnswer(request) !== (moment === 'question')) return null;
  if (moment === 'question') {
    const by = firstName((await nameOf(ctx, request.question?.by)) ?? 'Someone');
    return [`${by} has a question for you`, `${by} has a question about ${tool.name}`];
  }
  if (!(await canDecide(ctx, reader, found))) return null;
  const name = firstName(person.name);
  const quiet = moment === 'new' ? `${name} needs your decision` : `${name} answered you`;
  return [quiet, news[moment](name, tool.name, await wish(ctx, found))];
}

async function checkNews(ctx: QueryCtx, checkId: Id<'checks'>): Promise<News | null> {
  const check = await ctx.db.get('checks', checkId);
  const call = check?.status === 'waiting' && (await ctx.db.get('calls', check.callId));
  if (!call) return null;
  const { agent, label = `${call.actionTitle} in ${call.toolName}` } = call;
  return {
    quiet: { title: 'An AI app needs your OK', text: 'Nothing happens before you say yes.' },
    full: { title: `${withoutLinks(agent)} needs your OK`, text: withoutLinks(label) },
    path: `/checks/${checkId}`,
  };
}

async function overdueNews(ctx: QueryCtx, admin: Doc<'people'>, since: number): Promise<News | null> {
  const reminded = await ctx.db
    .query('requests')
    .withIndex('by_reminder', (q) => q.eq('status', 'waiting').gte('remindedAt', since))
    .take(MAX_COUNTED);
  const theirs: string[] = [];
  for (const request of reminded.filter((each) => each.reminders === 1 && !awaitsAnswer(each))) {
    const found = await loadRequest(ctx, request._id);
    const decider = found?.person.status === 'active' && (await deciderOf(ctx, found));
    const told = decider && [found.person._id, found.tool.ownerId, decider.person._id];
    if (told && !told.includes(admin._id)) theirs.push(request._id);
  }
  if (theirs.length === 0) return null;
  const title = `${plural(theirs.length, 'request waits', 'requests wait')} for you`;
  const words = { title, text: 'Nobody answered for more than a working day.' };
  return { quiet: words, full: words, path: theirs.length === 1 ? `/requests/${theirs[0]}` : '/requests' };
}

export async function newsFor(
  ctx: QueryCtx,
  reader: Doc<'people'>,
  about: Exclude<About, { type: 'device' }>,
): Promise<News | null> {
  if (about.type === 'overdue') return await overdueNews(ctx, reader, about.since);
  if (about.type === 'check') return await checkNews(ctx, about.checkId);
  const found = await loadRequest(ctx, about.requestId);
  const titles = found && (await titlesNow(ctx, reader, found, about));
  if (!titles) return null;
  const { request, tool } = found;
  const label = tool.logInputs ? request.attempt?.label : undefined;
  return {
    quiet: { title: titles[0], text: 'Open it to see what it is about.' },
    full: { title: titles[1], text: label ? withoutLinks(label) : 'Open it to read more.' },
    path: `/requests/${request._id}`,
  };
}

export async function requestMade(ctx: MutationCtx, requestId: Id<'requests'>, outcome: keyof typeof news = 'new') {
  const waiting = await loadWaiting(ctx, requestId);
  if (!waiting) return;
  const { request, person, tool, decider, admins } = waiting;
  const wanted = await wish(ctx, waiting);
  const deciders = decider ? [decider.person] : admins;
  if (outcome === 'new' || outcome === 'answer') {
    await ring(ctx, deciders, { type: 'request', requestId, moment: outcome });
  }
  await tell(ctx, deciders, {
    subject: news[outcome](firstName(person.name), tool.name, wanted),
    lines: [
      ...forAsker(waiting),
      ...(decider?.standsInFor ? [`You decide for ${decider.standsInFor.name} at the moment.`] : []),
      `${person.name} wants to ${wanted}.`,
      request.beyondLimit ?? `This would let ${firstName(person.name)} ${levelWords[request.level]}.`,
      ...wantedOnce(waiting),
    ],
    quote: reasonOf(request),
    button: reviewButton(request),
  });
}

async function tellAsker(
  ctx: MutationCtx,
  { request, person }: Loaded,
  message: Omit<Mail, 'to' | 'button'> & { button?: Mail['button'] },
) {
  if (person.status !== 'active') return;
  const button = { label: 'See your request', path: `/requests/${request._id}` };
  await tell(ctx, [person], { button, ...message });
}

export async function questionAsked(ctx: MutationCtx, requestId: Id<'requests'>) {
  const found = await loadRequest(ctx, requestId);
  const question = found?.request.question;
  if (!found || !question) return;
  const by = firstName((await nameOf(ctx, question.by)) ?? 'Someone');
  await ring(ctx, [found.person], { type: 'request', requestId, moment: 'question' });
  await tellAsker(ctx, found, {
    subject: `${by} has a question about ${found.tool.name}`,
    lines: [`${by} wants to know more before deciding. Your request stays open.`],
    quote: { label: `${by} asks:`, text: question.text },
    button: { label: 'Answer', path: `/requests/${requestId}` },
  });
}

export async function answerTakenBack(ctx: MutationCtx, requestId: Id<'requests'>, by: Doc<'people'>) {
  const found = await loadRequest(ctx, requestId);
  if (!found) return;
  const name = firstName(by.name);
  const subject =
    found.request.status === 'waiting'
      ? `${name} is looking at your request for ${found.tool.name} again`
      : `${name} took back what was allowed once in ${found.tool.name}`;
  await tellAsker(ctx, found, { subject, lines: [`${subject}. The earlier answer no longer counts.`] });
}

async function answerOf(ctx: QueryCtx, { request, tool }: Loaded) {
  const by = firstName((await nameOf(ctx, request.decidedBy)) ?? 'Someone');
  const owner = await nameOf(ctx, request.decidedFor);
  const decider = owner ? `${by} for ${firstName(owner)}` : by;
  if (request.status === 'declined') return { by, subject: `${decider} did not open ${tool.name}` };
  return { by, subject: request.openedOnce ? `${decider} said yes, once` : `${decider} opened ${tool.name}` };
}

export async function requestDecided(ctx: MutationCtx, requestId: Id<'requests'>) {
  const found = await loadRequest(ctx, requestId);
  if (found?.request.agent === SCRIPTED_AGENT) {
    await ctx.scheduler.runAfter(0, internal.demoAgent.carryOn, { requestId });
  }
  if (!found || found.request.decidedBy === found.person._id) return;
  const { request, tool } = found;
  const { by, subject } = await answerOf(ctx, found);
  const answer = { type: 'request' as const, requestId, moment: 'decided' as const, decidedAt: request.decidedAt };
  await ring(ctx, [found.person], answer, { afterMs: AI_APP_TURN_MS });
  const wrote = request.note ? { label: `${by} wrote:`, text: request.note } : undefined;
  if (request.status === 'declined') {
    await tellAsker(ctx, found, { subject, lines: [`${subject}.`], quote: wrote });
    return;
  }
  const allowed = request.openedOnce
    ? `Exactly this is allowed, one time: ${(tool.logInputs && request.attempt?.label) || `what ${request.agent ?? 'your AI app'} tried in ${tool.name}`}. Nothing else was opened.`
    : `You can now ${levelWords[request.openedLevel ?? request.level]}.`;
  const lines = [
    `${subject}.`,
    allowed,
    ...(tool.account === 'personal'
      ? [`You also need your own account in ${tool.name}. You can connect it on the tool page.`]
      : []),
    ...(request.note ? [`${by} wrote: ${request.note}`] : []),
    ...(request.agent
      ? [
          `If ${request.agent} is still waiting, it carries on by itself. If it has stopped, ${tool.logInputs ? 'tell it:' : 'open the answer and copy the text for it.'}`,
        ]
      : []),
  ];
  await tellAsker(ctx, found, {
    subject,
    lines,
    ...(request.agent
      ? {
          quote: tool.logInputs ? { label: '', text: await goOnWords(ctx, found) } : undefined,
          button: { label: 'See the answer and copy the text', path: `/requests/${requestId}` },
        }
      : { button: { label: `See ${tool.name}`, path: `/tools/${tool.slug}` } }),
  });
}

export async function standInNamed(ctx: MutationCtx, owner: Doc<'people'>, standIn: Doc<'people'>, until: number) {
  const day = dayFormat.format(until - DAY / 2);
  await tell(ctx, [standIn], {
    subject: `You decide for ${firstName(owner.name)} until ${day}`,
    lines: [
      `${owner.name} asked you to decide about requests for their tools until ${day}. It ends by itself.`,
      'You get an email for each request. Your own requests are decided by someone else.',
      'You can open for the person who asks, up to what they ask for. Groups and more stay with the owner.',
    ],
    button: { label: 'See the requests', path: '/requests' },
  });
}

export async function ownerIsBack(ctx: MutationCtx, owner: Doc<'people'>, { did, rows }: WhileAway) {
  if (owner.status !== 'active') return;
  const summary = `While you were away, ${did}`;
  await tell(ctx, [owner], {
    subject: summary,
    lines: [`${summary}.`, 'You can change every answer on the page of the tool.'],
    quote: {
      label: 'This was decided for you:',
      text: rows
        .map(({ words, forAsker: name }) =>
          name ? `Look closely, this is for ${firstName(name)} personally: ${words}` : words,
        )
        .join('\n'),
    },
    button: { label: 'See each answer', path: '/' },
  });
}

export async function selfGain(
  ctx: MutationCtx,
  { actor, toolId, detail }: { actor: Doc<'people'>; toolId: Id<'tools'>; detail: string },
) {
  const tool = await ctx.db.get('tools', toolId);
  const owner = tool && (await ctx.db.get('people', tool.ownerId));
  if (!tool || owner?.status !== 'active' || owner._id === actor._id) return;
  await tell(ctx, [owner], {
    subject: `${firstName(actor.name)} opened ${tool.name} for themselves`,
    lines: [`This is about ${tool.name}, which you own.`, `${detail}.`],
    button: { label: 'See who can use it', path: `/tools/${tool.slug}?tab=people` },
  });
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
  for (const ownerId of ownerIds) {
    const owner = await ctx.db.get('people', ownerId);
    if (owner?.status !== 'active') continue;
    const tools = opened.flat().filter((tool) => tool.ownerId === ownerId);
    await tell(ctx, [owner], {
      subject: `${firstName(actor.name)} added ${added} to ${group.name}`,
      lines: [`${actor.name} added ${added} to ${group.name}. The group opens these tools of yours:`],
      quote: { label: '', text: tools.map((tool) => tool.line).join('\n') },
      button: { label: 'See the group', path: `/groups/${group._id}` },
    });
  }
}

export function oneWorkingDayBefore(now: number) {
  const isWeekend = (time: number) => [0, 6].includes(new Date(time).getUTCDay());
  if (isWeekend(now)) return null;
  return isWeekend(now - DAY) ? now - 3 * DAY : now - DAY;
}

function isWithAsker(request: Doc<'requests'>, cutoff: number) {
  if (!request.question) return false;
  return awaitsAnswer(request) || (request.earlier?.at(-1)?.at ?? 0) > cutoff;
}

export const escalate = internalMutation({
  args: { since: v.optional(v.number()) },
  handler: async (ctx, { since = Date.now() }): Promise<void> => {
    const cutoff = oneWorkingDayBefore(since);
    if (cutoff === null) return;
    const overdue = await ctx.db
      .query('requests')
      .withIndex('by_status', (q) => q.eq('status', 'waiting').eq('escalated', false).lt('_creationTime', cutoff))
      .take(MAX_LOOKED_AT);
    const stillWaiting = await ctx.db
      .query('requests')
      .withIndex('by_reminder', (q) => q.eq('status', 'waiting').gt('remindedAt', undefined).lte('remindedAt', cutoff))
      .take(MAX_LOOKED_AT);
    const due = [...overdue, ...stillWaiting].filter((request) => !isWithAsker(request, cutoff)).slice(0, MAX_AT_ONCE);
    for (const { _id: requestId, reminders: sent = 0 } of due) {
      const reminders = sent + 1;
      const remindedAt = reminders < MAX_REMINDERS ? Date.now() : undefined;
      await ctx.db.patch('requests', requestId, { escalated: true, reminders, remindedAt });
      await requestOverdue(ctx, requestId);
    }
    if (due.length === MAX_AT_ONCE) await ctx.scheduler.runAfter(0, internal.notify.escalate, { since });
    else await ring(ctx, await activeAdmins(ctx), { type: 'overdue', since });
  },
});

async function requestOverdue(ctx: MutationCtx, requestId: Id<'requests'>) {
  const waiting = await loadWaiting(ctx, requestId);
  if (waiting?.person.status !== 'active') return;
  const { request, person, tool, decider, admins } = waiting;
  const message = {
    subject: `${firstName(person.name)} is still waiting for ${tool.name}`,
    quote: reasonOf(request),
    button: reviewButton(request),
  };
  const days = request.reminders === 1 ? 'a working day' : `${request.reminders} working days`;
  const asked = `${person.name} wants to ${await wish(ctx, waiting)} and has waited for more than ${days}.`;
  const silent = `${decider?.person.name ?? (await nameOf(ctx, tool.ownerId)) ?? ''} has not answered yet. As an admin you can decide too.`;
  await tell(ctx, decider ? [decider.person] : [], { ...message, lines: [...forAsker(waiting), asked] });
  await tell(ctx, admins, { ...message, lines: [...forAsker(waiting), asked, silent] });
}
