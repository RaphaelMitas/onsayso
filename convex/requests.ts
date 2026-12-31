import type { Infer } from 'convex/values';
import { countYes } from './lib/counts';
import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { internalMutation, mutation, query } from './_generated/server';
import { assertGrantable } from './grants';
import type { Level, Subject } from './lib/access';
import { accessOf, covers, grantOf, groupsOf, levelIn, levelOn, sameSubject } from './lib/access';
import { levelWords } from './lib/describe';
import { appOf } from './lib/agentChoice';
import type { Agent } from './lib/gateway';
import { gapsIn, gapWords, labelOf, readInput } from './lib/input';
import { limits } from './lib/limits';
import { maskedInput } from './lib/mask';
import { beyondLimit, lastDayOf, limitOffer } from './lib/ownerLimit';
import { approve, setGrant, waitingOf, waitingOn } from './lib/openAccess';
import { exactInput, hasGaps, openPass, passFrom, unusedPasses } from './lib/passes';
import { firstName, nameOf, personCard, subjectCard, subjectName } from './lib/present';
import { receiptOf } from './lib/receipt';
import { refuse } from './lib/refuse';
import type { Asked } from './lib/requestFacts';
import {
  attemptOf,
  awaitsAnswer,
  factsFor,
  forgetAttemptLater,
  forgetWords,
  isForAsker,
  keptAttempt,
  membersOf,
  passOf,
  peopleHere,
  reasonsOf,
  UNDO_MS,
  versionOf,
  writerOf,
} from './lib/requestFacts';
import type { AskOutcome } from './lib/requestNews';
import { goOnWords } from './lib/requestNews';
import {
  activeAdmins,
  canDecide,
  decidersOf,
  log,
  needsAdmin,
  requirePerson,
  runsTool,
  standsInFor,
} from './lib/viewer';
import { answerTakenBack, questionAsked, requestDecided, requestMade, selfGain } from './notify';
import { level, subject } from './schema';
import { actionsOf, latestRequest } from './tools';

const MAX_REASON = 500;
const MAX_USES = 100;
const MAX_WAITING = 500;
const MAX_CHANGES = 10;
const MAX_TOGETHER = 50;
const KEPT_IN_LIST_MS = 30 * 24 * 60 * 60_000;
const nameList = new Intl.ListFormat('en-GB');
const NEWS_MS = 3 * 24 * 60 * 60_000;

type Attempt = { action: Doc<'actions'>; input: string; agent: Agent };
type Ask = {
  person: Doc<'people'>;
  tool: Doc<'tools'>;
  level: Level;
  reason: string;
  agent?: string;
  attempt?: Attempt;
};

const trimmed = (text: string | undefined) => text?.trim().slice(0, MAX_REASON) || undefined;

const withLabel = (tool: Doc<'tools'>, words: string, label: string | undefined) =>
  tool.logInputs && label ? `${words}: ${label}` : words;

function readyAttempt({ action, input, agent }: Attempt) {
  const label = labelOf(action, maskedInput(readInput(input)));
  return { actionId: action._id, input: exactInput(input), label, agent };
}

export async function askFor(ctx: MutationCtx, args: Ask): Promise<{ requestId: Id<'requests'>; outcome: AskOutcome }> {
  const { person, tool } = args;
  if (tool.status !== 'active') refuse(`${tool.name} is not available right now.`);
  const wanted = args.attempt?.action.level === 'change' ? 'change' : args.level;
  const isOpen = covers(await levelOn(ctx, person, tool), wanted);
  const attempt = args.attempt && readyAttempt(args.attempt);
  const isOwn = tool.ownerId === person._id;
  const beyond = args.attempt && !isOwn && (await beyondLimit(ctx, { ...args.attempt, personId: person._id }));
  const waiting = await waitingOf(ctx, person._id, tool._id);
  const same = waiting.find((request) => {
    if (!isOpen) return request.beyondLimit === undefined;
    if (!attempt) return request.beyondLimit !== undefined && awaitsAnswer(request);
    return request.attempt?.actionId === attempt.actionId && request.attempt.input === attempt.input;
  });
  if (isOpen && !beyond && !same) refuse(`${tool.name} is already open for you.`);
  const reason = trimmed(args.reason) ?? refuse('Say what you need it for.');
  if (args.attempt && attempt) {
    const { action, input } = args.attempt;
    const gaps = isOpen ? gapsIn(action.inputSchema, input) : [];
    if (gaps.length > 0) refuse(`Missing: ${gapWords(gaps)}. Nothing was asked yet, send all of it.`);
    const pass = await openPass(ctx, { personId: person._id, ...attempt });
    if (pass && !(beyond && hasGaps(action, pass))) {
      refuse('This is already allowed, once. Send the same action again with exactly the same input.');
    }
  }
  if (same) {
    const ask = { reason, level: isOpen ? same.level : wanted, agent: args.agent, attempt };
    return { requestId: same._id, outcome: await addTo(ctx, { request: same, person, tool, ask }) };
  }
  const limit = await limits.limit(ctx, 'accessRequests', { key: person._id });
  if (!limit.ok) refuse('That is a lot of requests in one hour. Wait a few minutes, then ask again.');
  const requestId = await ctx.db.insert('requests', {
    personId: person._id,
    toolId: tool._id,
    level: wanted,
    reason,
    agent: args.agent,
    attempt,
    beyondLimit: isOpen && beyond ? beyond : undefined,
    status: 'waiting',
    escalated: false,
  });
  await log(ctx, {
    kind: 'request.made',
    actorId: person._id,
    personId: person._id,
    toolId: tool._id,
    detail: withLabel(
      tool,
      `${person.name} asked ${isOpen ? 'for one above the limit' : `to ${levelWords[wanted]}`}`,
      attempt?.label,
    ),
  });
  await requestMade(ctx, requestId);
  return { requestId, outcome: 'new' };
}

export async function openRequest(ctx: MutationCtx, args: Ask): Promise<Id<'requests'>> {
  return (await askFor(ctx, args)).requestId;
}

function attemptWords({ logInputs }: Doc<'tools'>, before: string | undefined, now: string) {
  if (!logInputs) return 'changed what exactly is asked for';
  if (before === now) return `changed the details of: ${now}`;
  return `now asks for: ${now}${before ? `. Before: ${before}` : ''}`;
}

async function addTo(
  ctx: MutationCtx,
  args: {
    request: Doc<'requests'>;
    person: Doc<'people'>;
    tool: Doc<'tools'>;
    ask: Pick<Doc<'requests'>, 'reason' | 'level' | 'agent' | 'attempt'>;
  },
): Promise<AskOutcome> {
  const { request, person, tool, ask } = args;
  const earlier = request.earlier ?? [];
  const isMore = !covers(request.level, ask.level);
  const isLess = !covers(ask.level, request.level);
  const isNewReason = ![request, ...earlier].some(({ reason }) => reason === ask.reason);
  const isNewAttempt =
    ask.attempt !== undefined &&
    (ask.attempt.actionId !== request.attempt?.actionId || ask.attempt.input !== request.attempt.input);
  const isOtherApp =
    ask.attempt?.agent !== undefined &&
    request.attempt?.agent !== undefined &&
    appOf(ask.attempt.agent) !== appOf(request.attempt.agent);
  const question = awaitsAnswer(request) ? request.question : undefined;
  if (question && !isNewReason) {
    refuse(`${await nameOf(ctx, question.by)} asked: “${question.text}” Answer that with a new reason.`);
  }
  if (!isMore && !isLess && !isNewReason && !isNewAttempt && !isOtherApp) return 'same';
  if (earlier.length >= MAX_CHANGES) refuse('You already added a lot to this request. Wait for the answer.');
  const attempt = ask.attempt ?? (isLess ? undefined : request.attempt);
  const before = request.attempt?.label;
  const change = {
    level: request.level,
    reason: request.reason,
    agent: writerOf(request),
    at: Date.now(),
    wanted: isNewAttempt || isLess ? before : undefined,
  };
  await ctx.db.patch('requests', request._id, {
    level: ask.level,
    reason: ask.reason,
    agent: ask.agent ?? request.agent,
    typedByPerson: ask.agent === undefined,
    attempt,
    earlier: [...earlier, change],
    question: question ? { ...question, answer: ask.reason } : request.question,
  });
  const changes = [
    isMore && `now also asks to ${levelWords[ask.level]}`,
    isLess && `now asks only to ${levelWords[ask.level]}`,
    question && `answered: ${ask.reason}`,
    isNewAttempt && ask.attempt && attemptWords(tool, before, ask.attempt.label),
    isOtherApp && `now asks through ${ask.agent}`,
  ].filter((words) => typeof words === 'string');
  for (const words of changes.length > 0 ? changes : ['added to the reason']) {
    const entry = { actorId: person._id, personId: person._id, toolId: tool._id };
    await log(ctx, { kind: 'request.changed', ...entry, detail: `${person.name} ${words}` });
  }
  if (isOtherApp && !isMore && !isLess && !isNewReason && !isNewAttempt) return 'same';
  const isOther = isNewAttempt && before !== undefined;
  const outcome = isMore ? 'more' : question ? 'answer' : isOther ? 'attempt' : isLess ? 'less' : 'reason';
  if (outcome !== 'reason' || (isNewReason && earlier.length === 0)) await requestMade(ctx, request._id, outcome);
  return outcome;
}

export const make = mutation({
  args: { toolId: v.id('tools'), level, reason: v.string() },
  handler: async (ctx, { toolId, ...args }) => {
    const person = await requirePerson(ctx);
    const tool = (await ctx.db.get('tools', toolId)) ?? refuse('This tool no longer exists.');
    return await openRequest(ctx, { person, tool, ...args });
  },
});

export const withdraw = mutation({
  args: { requestId: v.id('requests') },
  handler: async (ctx, { requestId }) => {
    const person = await requirePerson(ctx);
    const request = await ctx.db.get('requests', requestId);
    if (request?.personId !== person._id || request.status !== 'waiting') refuse('This request is already closed.');
    const decidedAt = Date.now();
    await ctx.db.patch('requests', requestId, { status: 'withdrawn', decidedAt });
    await log(ctx, {
      kind: 'request.withdrawn',
      actorId: person._id,
      toolId: request.toolId,
      detail: `${person.name} withdrew the request`,
    });
    await forgetAttemptLater(ctx, requestId, decidedAt);
  },
});

async function toolsOf(ctx: QueryCtx, person: Doc<'people'>) {
  const away = await ctx.db
    .query('people')
    .withIndex('by_stand_in', (q) => q.eq('standIn.personId', person._id))
    .take(MAX_WAITING);
  const owned = [person, ...away].map(
    async (owner) =>
      await ctx.db
        .query('tools')
        .withIndex('by_owner', (q) => q.eq('ownerId', owner._id))
        .take(MAX_WAITING),
  );
  return (await Promise.all(owned)).flat();
}

async function waitingFor(ctx: QueryCtx, person: Doc<'people'>) {
  const requests = person.isAdmin
    ? await ctx.db
        .query('requests')
        .withIndex('by_status', (q) => q.eq('status', 'waiting'))
        .take(MAX_WAITING)
    : (await Promise.all((await toolsOf(ctx, person)).map((tool) => waitingOn(ctx, tool._id)))).flat();
  const rows = await Promise.all(
    requests.map(async (request) => {
      const tool = await ctx.db.get('tools', request.toolId);
      const asker = await ctx.db.get('people', request.personId);
      if (!tool || asker?.status !== 'active' || !(await canDecide(ctx, person, { request, tool }))) return null;
      return {
        request,
        tool,
        asker,
        standsInFor: await standsInFor(ctx, person, { request, tool }),
        escalated: await needsAdmin(ctx, request, tool),
      };
    }),
  );
  const found = rows.filter((row) => row !== null).sort((a, b) => a.request._creationTime - b.request._creationTime);
  const isYours = ({ tool, standsInFor: owner, escalated }: (typeof found)[number]) =>
    tool.ownerId === person._id || owner !== null || escalated;
  const open = found.filter(({ request }) => !awaitsAnswer(request));
  return {
    yours: open.filter(isYours),
    others: open.filter((row) => !isYours(row)),
    asked: found.filter(
      (row) => awaitsAnswer(row.request) && (isYours(row) || row.request.question?.by === person._id),
    ),
  };
}

export const counts = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const { yours, others } = await waitingFor(ctx, person);
    const toAnswer = (await waitingOf(ctx, person._id)).filter(awaitsAnswer).length;
    return { yours: yours.length + toAnswer, others: others.length };
  },
});

async function titlesOf(ctx: QueryCtx, tool: Doc<'tools'>, wanted: Level) {
  const actions = await actionsOf(ctx, tool._id);
  return actions.filter((action) => action.enabled && action.level === wanted).map((action) => action.title);
}

export const inbox = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await requirePerson(ctx);
    const { yours, others, asked } = await waitingFor(ctx, viewer);
    const card = async ({ request, tool, asker, escalated, standsInFor: owner }: (typeof yours)[number]) => {
      return {
        id: request._id,
        person: asker.name,
        isMine: request.personId === viewer._id,
        isForAsker: isForAsker(request, asker),
        canOnce: (await attemptOf(ctx, request))?.canOnce === true,
        isBeyond: request.beyondLimit !== undefined,
        tool: { slug: tool.slug, name: tool.name },
        owner: await nameOf(ctx, tool.ownerId),
        standsInFor: owner?.name ?? null,
        level: request.level,
        version: versionOf(request),
        titles: await titlesOf(ctx, tool, request.level),
        reason: request.reason,
        reasons: reasonsOf(request).map(({ reason }) => reason),
        wantedTo: request.attempt?.label ?? null,
        question: awaitsAnswer(request) ? (request.question?.text ?? null) : null,
        agent: request.agent ?? null,
        askedAt: request._creationTime,
        escalated,
      };
    };
    return {
      yours: await Promise.all(yours.map(card)),
      others: await Promise.all(others.map(card)),
      asked: await Promise.all(asked.map(card)),
    };
  },
});

async function takenBackOf(ctx: QueryCtx, { takenBack }: Doc<'requests'>) {
  return takenBack ? { by: (await nameOf(ctx, takenBack.by)) ?? '', at: takenBack.at } : null;
}

async function outcomeCard(ctx: QueryCtx, request: Doc<'requests'>, tool: Doc<'tools'>) {
  return {
    id: request._id,
    status: request.status,
    tool: { slug: tool.slug, name: tool.name },
    level: request.openedLevel ?? request.level,
    titles: await titlesOf(ctx, tool, request.level),
    reason: request.reason,
    agent: request.agent ?? null,
    note: request.note ?? null,
    once: await passOf(ctx, request),
    takenBack: await takenBackOf(ctx, request),
    question: awaitsAnswer(request) ? (request.question?.text ?? null) : null,
    decidedBy: await nameOf(ctx, request.decidedBy),
    decidedFor: await nameOf(ctx, request.decidedFor),
    at: request.decidedAt ?? request._creationTime,
  };
}

const isAnswered = ({ status }: Doc<'requests'>) => status === 'approved' || status === 'declined';

async function aboutWords(ctx: QueryCtx, request: Doc<'requests'>, tool: Doc<'tools'>) {
  if (!tool.logInputs) return null;
  const became = await receiptOf(ctx, request);
  return became?.label ?? (await keptAttempt(ctx, request))?.label ?? null;
}

export const decided = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const since = Date.now() - KEPT_IN_LIST_MS;
    const recent = person.isAdmin
      ? await ctx.db
          .query('requests')
          .withIndex('by_time_decided', (q) => q.gt('decidedAt', since))
          .order('desc')
          .take(MAX_WAITING)
      : (
          await Promise.all(
            (await toolsOf(ctx, person)).map(
              async (tool) =>
                await ctx.db
                  .query('requests')
                  .withIndex('by_tool_decision', (q) => q.eq('toolId', tool._id).gt('decidedAt', since))
                  .order('desc')
                  .take(MAX_WAITING),
            ),
          )
        ).flat();
    const allowed = await Promise.all(
      (await unusedPasses(ctx)).map(({ requestId }) => ctx.db.get('requests', requestId)),
    );
    const known = new Map([...recent, ...allowed].flatMap((request) => (request ? [[request._id, request]] : [])));
    const rows = await Promise.all(
      [...known.values()].filter(isAnswered).map(async (request) => {
        const tool = await ctx.db.get('tools', request.toolId);
        const asker = await ctx.db.get('people', request.personId);
        if (!tool || !(await canDecide(ctx, person, { request, tool }))) return null;
        return {
          ...(await outcomeCard(ctx, request, tool)),
          person: asker?.name ?? 'Someone who left',
          about: await aboutWords(ctx, request, tool),
          isForAsker: asker !== null && isForAsker(request, asker),
          isMine: request.personId === person._id,
          openedForGroup: request.openedFor?.type === 'group' ? await subjectName(ctx, request.openedFor) : null,
        };
      }),
    );
    return rows.filter((row) => row !== null).sort((a, b) => b.at - a.at);
  },
});

async function myRequests(ctx: QueryCtx, person: Doc<'people'>) {
  return await ctx.db
    .query('requests')
    .withIndex('by_person', (q) => q.eq('personId', person._id))
    .take(MAX_WAITING);
}

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const since = Date.now() - KEPT_IN_LIST_MS;
    const requests = (await myRequests(ctx, person)).filter(
      ({ status, decidedAt = 0 }) => status === 'waiting' || decidedAt > since,
    );
    const admins = await activeAdmins(ctx);
    const rows = await Promise.all(
      requests.map(async (request) => {
        const tool = await ctx.db.get('tools', request.toolId);
        if (!tool) return null;
        return {
          ...(await outcomeCard(ctx, request, tool)),
          ...(await decidersOf(ctx, { request, tool }, admins)),
          escalated: await needsAdmin(ctx, request, tool),
        };
      }),
    );
    const isWaiting = ({ status }: { status: string }) => Number(status === 'waiting');
    return rows.filter((row) => row !== null).sort((a, b) => isWaiting(b) - isWaiting(a) || b.at - a.at);
  },
});

export async function isUsed(ctx: QueryCtx, request: Doc<'requests'>) {
  const { status, personId, toolId, decidedAt = 0, openedOnce } = request;
  if (status !== 'approved') return false;
  if (openedOnce) return (await passOf(ctx, request)) === 'used';
  const calls = await ctx.db
    .query('calls')
    .withIndex('by_person', (q) => q.eq('personId', personId).gt('_creationTime', decidedAt))
    .take(MAX_USES);
  return calls.some((call) => call.toolId === toolId && call.status !== 'refused');
}

export const news = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const answered = async (status: 'approved' | 'declined') =>
      await ctx.db
        .query('requests')
        .withIndex('by_decision', (q) =>
          q
            .eq('personId', person._id)
            .eq('status', status)
            .gt('decidedAt', Date.now() - NEWS_MS),
        )
        .order('desc')
        .take(MAX_WAITING);
    const asked = (await waitingOf(ctx, person._id)).filter(awaitsAnswer);
    const unseen = [...asked, ...(await answered('approved')), ...(await answered('declined'))].filter(
      ({ seenAt, decidedBy }) => seenAt === undefined && decidedBy !== person._id,
    );
    const rows = await Promise.all(
      unseen.map(async (request) => {
        const tool = await ctx.db.get('tools', request.toolId);
        if (!tool || (await isUsed(ctx, request))) return null;
        return { ...(await outcomeCard(ctx, request, tool)), askedBy: await nameOf(ctx, request.question?.by) };
      }),
    );
    return rows.filter((row) => row !== null);
  },
});

export const seen = mutation({
  args: { requestId: v.id('requests') },
  handler: async (ctx, { requestId }) => {
    const person = await requirePerson(ctx);
    const request = await ctx.db.get('requests', requestId);
    if (request?.personId === person._id && request.seenAt === undefined) {
      await ctx.db.patch('requests', requestId, { seenAt: Date.now() });
    }
  },
});

export const get = query({
  args: { requestId: v.string() },
  handler: async (ctx, args) => {
    const viewer = await requirePerson(ctx);
    const requestId = ctx.db.normalizeId('requests', args.requestId);
    const request = requestId && (await ctx.db.get('requests', requestId));
    const tool = request && (await ctx.db.get('tools', request.toolId));
    const person = request && (await ctx.db.get('people', request.personId));
    if (!tool || !person) return null;
    const asked = { request, tool, person };
    const isMine = viewer._id === person._id;
    const decides = await canDecide(ctx, viewer, asked);
    if (!isMine && !decides) return null;
    const here = await peopleHere(ctx);
    const canManage = runsTool(viewer, tool);
    const groups = tool.allowGroups && canManage ? await groupsOf(ctx, person._id) : [];
    const cards = await Promise.all(
      groups.map(async ({ group }) => {
        const who = { type: 'group' as const, id: group._id };
        return {
          ...(await subjectCard(ctx, who, here.roster)),
          manager: await nameOf(ctx, group.managerId),
          members: decides ? await membersOf(ctx, who, here) : [],
        };
      }),
    );
    const actions = (await actionsOf(ctx, tool._id)).filter((action) => action.enabled);
    const titles = (wanted: Level) => actions.filter((action) => action.level === wanted).map((action) => action.title);
    const { question, openedFor } = request;
    const limited = request.beyondLimit && request.attempt && (await ctx.db.get('actions', request.attempt.actionId));
    const lastDay = limited && decides ? await lastDayOf(ctx, limited, (use) => use.person === person._id) : null;
    const wanted = canManage && request.status === 'approved' && tool.logInputs ? request.attempt : undefined;
    const wantedAction = wanted && (await ctx.db.get('actions', wanted.actionId));
    const once = await passOf(ctx, request);
    const opened = openedFor && (await grantOf(ctx, tool._id, openedFor));
    const held = levelIn((await accessOf(ctx, person)).get(tool._id));
    return {
      id: request._id,
      status: request.status,
      level: request.level,
      version: versionOf(request),
      reason: request.reason,
      reasons: reasonsOf(request),
      agent: request.agent ?? null,
      attempt: await attemptOf(ctx, request),
      beyond: request.beyondLimit && limited ? { why: request.beyondLimit, action: limited.name, lastDay } : null,
      limitOffer: wantedAction ? await limitOffer(ctx, wantedAction, wanted.input) : null,
      question: question && {
        text: question.text,
        by: await nameOf(ctx, question.by),
        at: question.at,
        isOpen: awaitsAnswer(request),
      },
      askedAt: request._creationTime,
      escalated: await needsAdmin(ctx, request, tool),
      ...(await decidersOf(ctx, asked, await activeAdmins(ctx))),
      note: request.note ?? null,
      decidedBy: await nameOf(ctx, request.decidedBy),
      decidedFor: await nameOf(ctx, request.decidedFor),
      decidedAt: request.decidedAt ?? null,
      once,
      became: await receiptOf(ctx, request),
      takenBack: await takenBackOf(ctx, request),
      undoUntil:
        request.decidedAt !== undefined && decides && (await undoProblem(ctx, viewer, asked)) === null
          ? request.decidedAt + UNDO_MS
          : null,
      goOn:
        request.status === 'approved' && request.agent && (once === 'ready' || (!once && held))
          ? await goOnWords(ctx, asked)
          : null,
      openedLevel: request.openedLevel ?? null,
      openedFor: openedFor ? await subjectCard(ctx, openedFor, here.roster) : null,
      openNow: openedFor?.type === 'group' && !isMine ? (opened?.level ?? null) : held,
      isGrantOpen: Boolean(opened),
      person: personCard(person),
      isPaused: person.status !== 'active',
      tool: {
        id: tool._id,
        slug: tool.slug,
        name: tool.name,
        browser: tool.browser,
        account: tool.account ?? null,
        owner: await nameOf(ctx, tool.ownerId),
      },
      can: { look: titles('look'), change: titles('change') },
      checks: actions.filter((action) => action.level === 'change').map(({ title, check }) => ({ title, check })),
      facts: decides ? await factsFor(ctx, asked, here) : null,
      groups: cards.sort((a, b) => a.size - b.size),
      isMine,
      canManage,
      canDecide: decides,
    };
  },
});

async function toDecide(ctx: QueryCtx, actor: Doc<'people'>, requestId: Id<'requests'>) {
  const request = (await ctx.db.get('requests', requestId)) ?? refuse('This request no longer exists.');
  const tool = (await ctx.db.get('tools', request.toolId)) ?? refuse('This tool no longer exists.');
  const person = (await ctx.db.get('people', request.personId)) ?? refuse('This person no longer exists.');
  if (!(await canDecide(ctx, actor, { request, tool }))) {
    if (runsTool(actor, tool)) refuse("You can't decide your own request.");
    refuse('Only the owner of this tool or an admin can decide.');
  }
  return { request, tool, person, owner: await standsInFor(ctx, actor, { request, tool }) };
}

const note = v.optional(v.string());
const seenBefore = v.object({ level, version: v.number() });
const decision = v.union(
  v.object({ type: v.literal('open'), subject, level, note }),
  v.object({ type: v.literal('once'), note }),
  v.object({ type: v.literal('decline'), note }),
);

type Deciding = {
  actor: Doc<'people'>;
  requestId: Id<'requests'>;
  seen: Infer<typeof seenBefore>;
  decision: Infer<typeof decision>;
};

async function settle(ctx: MutationCtx, { actor, requestId, seen: shown, decision: made }: Deciding) {
  const asked = await toDecide(ctx, actor, requestId);
  const { request, tool, person, owner } = asked;
  if (request.status !== 'waiting') refuse('Someone already decided this request.');
  if (shown.version !== versionOf(request)) {
    refuse(
      covers(shown.level, request.level)
        ? `${person.name} just added something to this request. Read it, then decide.`
        : `${person.name} now also wants to ${levelWords[request.level]}. Read it, then decide.`,
    );
  }
  const answer = {
    decidedBy: actor._id,
    decidedFor: owner?._id,
    decidedAt: Date.now(),
    note: trimmed(made.note),
    seenAt: undefined,
    agentToldAt: undefined,
    forAsker: isForAsker(request, person),
  };
  const entry = { actorId: actor._id, personId: person._id, toolId: tool._id };
  const forOwner = owner ? `For ${owner.name}: ` : '';
  const asker = { type: 'person' as const, id: person._id };
  if (made.type !== 'decline') await assertGrantable(ctx, tool, made.type === 'open' ? made.subject : asker);
  if (made.type === 'decline') {
    await ctx.db.patch('requests', requestId, { status: 'declined', ...answer });
    const why = answer.note ? `: ${answer.note}` : '';
    await log(ctx, { kind: 'request.declined', ...entry, detail: `${forOwner}Declined for ${person.name}${why}` });
    await forgetAttemptLater(ctx, requestId, answer.decidedAt);
    await requestDecided(ctx, requestId);
  } else if (made.type === 'once') {
    await ctx.db.patch('requests', requestId, { status: 'approved', openedOnce: true, ...answer });
    await givePass(ctx, actor, asked);
    await countYes(ctx, requestId, answer.decidedAt);
    const action = request.attempt && (await ctx.db.get('actions', request.attempt.actionId));
    const what = tool.logInputs ? request.attempt?.label : action?.title;
    const detail = `${forOwner}Allowed once for ${person.name}: ${what}`;
    await log(ctx, { kind: 'pass.given', ...entry, detail });
    if (person._id === actor._id) await selfGain(ctx, { actor, toolId: tool._id, detail });
    await forgetAttemptLater(ctx, requestId, answer.decidedAt);
    await requestDecided(ctx, requestId);
  } else {
    if (request.beyondLimit) refuse('This is above the limit. Allow it once, or change the limit.');
    const who = made.subject;
    const isForPerson = sameSubject(who, asker);
    if (!runsTool(actor, tool) && !(isForPerson && covers(request.level, made.level))) {
      refuse(`You decide for ${owner?.name}. You can open this only for ${person.name}, and not for more than asked.`);
    }
    if (!isForPerson) {
      const groups = await groupsOf(ctx, person._id);
      const isTheirs = groups.some(({ group }) => sameSubject({ type: 'group', id: group._id }, who));
      if (!isTheirs) refuse(`Choose ${person.name} or one of their groups.`);
    }
    const before = await grantOf(ctx, tool._id, who);
    const opened = before?.level === 'change' ? 'change' : made.level;
    await ctx.db.patch('requests', requestId, {
      ...answer,
      heldBefore: before?.level ?? null,
      grantBefore: before
        ? { openedBy: before.openedBy, selfApproved: before.selfApproved, requestId: before.requestId }
        : undefined,
    });
    await approve(ctx, requestId, { decidedBy: actor._id, openedFor: who, openedLevel: opened });
    await setGrant(ctx, { actor, toolId: tool._id, who, level: opened, requestId });
    await log(ctx, {
      kind: 'request.approved',
      ...entry,
      groupId: who.type === 'group' ? who.id : undefined,
      detail: `${forOwner}Opened for ${await subjectName(ctx, who)}: ${levelWords[opened]}`,
    });
  }
}

async function givePass(ctx: MutationCtx, actor: Doc<'people'>, { request, person }: Asked) {
  const { attempt } = request;
  if (!attempt || !(await attemptOf(ctx, request))?.canOnce) refuse('There is no exact action here to allow once.');
  await ctx.db.insert('passes', {
    ...attempt,
    personId: person._id,
    toolId: request.toolId,
    requestId: request._id,
    openedBy: actor._id,
  });
}

export const forgetAttempt = internalMutation({
  args: { requestId: v.id('requests'), decidedAt: v.optional(v.number()) },
  handler: async (ctx, { requestId, decidedAt }) => {
    const request = await ctx.db.get('requests', requestId);
    if (!request || request.status === 'waiting') return;
    if (decidedAt !== undefined && decidedAt !== request.decidedAt) return;
    const { attempt, toolId } = request;
    if (!(await ctx.db.get('tools', toolId))?.logInputs) return await forgetWords(ctx, requestId);
    if (attempt) await ctx.db.patch('requests', requestId, { attempt: { ...attempt, input: '' } });
  },
});

export const decide = mutation({
  args: { requestId: v.id('requests'), seen: seenBefore, decision },
  handler: async (ctx, args) => await settle(ctx, { ...args, actor: await requirePerson(ctx) }),
});

export const decideTogether = mutation({
  args: {
    requests: v.array(v.object({ requestId: v.id('requests'), seen: seenBefore })),
    decision: v.union(
      v.object({ type: v.literal('open') }),
      v.object({ type: v.literal('once') }),
      v.object({ type: v.literal('decline'), note }),
    ),
  },
  handler: async (ctx, { requests, decision: made }) => {
    const actor = await requirePerson(ctx);
    if (requests.length > MAX_TOGETHER) refuse(`Choose at most ${MAX_TOGETHER} requests at once.`);
    for (const { requestId, seen: shown } of requests) {
      const { request, person } = await toDecide(ctx, actor, requestId);
      const who = { type: 'person' as const, id: person._id };
      const each = made.type === 'open' ? { ...made, subject: who, level: request.level } : made;
      await settle(ctx, { actor, requestId, seen: shown, decision: each });
    }
  },
});

export const askBack = mutation({
  args: { requestId: v.id('requests'), text: v.string() },
  handler: async (ctx, { requestId, text }) => {
    const actor = await requirePerson(ctx);
    const { request, tool, person, owner } = await toDecide(ctx, actor, requestId);
    const question = trimmed(text) ?? refuse('Write your question.');
    if (person._id === actor._id) refuse('This is your own request.');
    if (request.status !== 'waiting') refuse('Someone already decided this request.');
    if (awaitsAnswer(request)) refuse(`${person.name} already has a question to answer.`);
    await ctx.db.patch('requests', requestId, {
      question: { text: question, by: actor._id, at: Date.now() },
      seenAt: undefined,
    });
    await log(ctx, {
      kind: 'request.changed',
      actorId: actor._id,
      personId: person._id,
      toolId: tool._id,
      detail: `${owner ? `For ${owner.name}: ` : ''}Asked ${person.name}: ${question}`,
    });
    await questionAsked(ctx, requestId);
  },
});

async function reopen(ctx: MutationCtx, request: Doc<'requests'>, actor: Doc<'people'>) {
  await ctx.db.patch('requests', request._id, {
    status: 'waiting',
    decidedBy: undefined,
    decidedFor: undefined,
    decidedAt: undefined,
    note: undefined,
    openedLevel: undefined,
    openedFor: undefined,
    openedOnce: undefined,
    heldBefore: undefined,
    grantBefore: undefined,
    forAsker: undefined,
    seenAt: undefined,
    agentToldAt: undefined,
  });
  await answerTakenBack(ctx, request._id, actor);
}

async function reopenAnsweredWith(
  ctx: MutationCtx,
  actor: Doc<'people'>,
  {
    _id,
    toolId,
    decidedAt,
    openedFor,
  }: Pick<Doc<'requests'>, '_id' | 'toolId'> & { decidedAt: number; openedFor: Subject },
) {
  const answeredWithIt = await ctx.db
    .query('requests')
    .withIndex('by_tool_decision', (q) => q.eq('toolId', toolId).gte('decidedAt', decidedAt))
    .take(MAX_WAITING);
  for (const other of answeredWithIt) {
    const cameWithIt =
      other._id !== _id &&
      other.decidedBy === actor._id &&
      other.heldBefore === undefined &&
      other.openedFor !== undefined &&
      sameSubject(other.openedFor, openedFor);
    if (cameWithIt && (await latestRequest(ctx, other.personId, toolId))?._id === other._id) {
      await reopen(ctx, other, actor);
    }
  }
}

async function undoProblem(ctx: QueryCtx, actor: Doc<'people'>, { request, tool, person }: Asked) {
  const { decidedAt = 0, openedFor, heldBefore, openedLevel } = request;
  if (request.status === 'waiting') return 'This already waits again.';
  if (request.status === 'withdrawn') return `${person.name} withdrew the request.`;
  if (request.decidedBy !== actor._id) return 'Only the person who decided can undo it.';
  if (Date.now() > decidedAt + UNDO_MS) {
    return 'This was more than 10 minutes ago. Change it on the page of the tool.';
  }
  if (!request.beyondLimit && (await latestRequest(ctx, person._id, tool._id))?._id !== request._id) {
    return `${person.name} already asked again. Decide the new request.`;
  }
  const once = await passOf(ctx, request);
  if (once === 'used') return 'This was already used, so it can’t be undone.';
  if (once === 'gone') return 'This was already taken back.';
  if (!openedFor) return null;
  const isAsOpened = heldBefore !== undefined && (await grantOf(ctx, tool._id, openedFor))?.level === openedLevel;
  return isAsOpened ? null : `This has changed since then. Look at who can use ${tool.name}.`;
}

async function undoOne(ctx: MutationCtx, actor: Doc<'people'>, asked: Awaited<ReturnType<typeof toDecide>>) {
  const { request, tool, person, owner } = asked;
  const { decidedAt = 0, openedFor, heldBefore = null, grantBefore } = request;
  const pass = await passFrom(ctx, request._id);
  if (pass) await ctx.db.delete('passes', pass._id);
  if (openedFor) {
    await setGrant(ctx, { actor, toolId: tool._id, who: openedFor, level: heldBefore });
    const grant = await grantOf(ctx, tool._id, openedFor);
    if (grant && grantBefore) {
      const { openedBy, selfApproved, requestId } = grantBefore;
      await ctx.db.patch('grants', grant._id, { openedBy, selfApproved, requestId });
    }
    if (openedFor.type !== 'person') await reopenAnsweredWith(ctx, actor, { ...request, decidedAt, openedFor });
  }
  await reopen(ctx, request, actor);
  await log(ctx, {
    kind: 'request.changed',
    actorId: actor._id,
    personId: person._id,
    toolId: tool._id,
    detail: `${owner ? `For ${owner.name}: ` : ''}Took back the answer to ${person.name}. The request waits again`,
  });
}

export const undo = mutation({
  args: { requestIds: v.array(v.id('requests')) },
  handler: async (ctx, { requestIds }) => {
    const actor = await requirePerson(ctx);
    if (requestIds.length > MAX_TOGETHER) refuse(`Choose at most ${MAX_TOGETHER} requests at once.`);
    const kept: { person: string; problem: string }[] = [];
    for (const requestId of requestIds) {
      const asked = await toDecide(ctx, actor, requestId);
      const problem = await undoProblem(ctx, actor, asked);
      if (problem) kept.push({ person: asked.person.name, problem });
      else await undoOne(ctx, actor, asked);
    }
    const problem = requestIds.length === 1 ? kept[0]?.problem : keptWords(kept);
    if (problem && kept.length === requestIds.length) refuse(problem);
    return { undone: requestIds.length - kept.length, problem: problem || null };
  },
});

function keptWords(kept: { person: string; problem: string }[]) {
  const problems = [...new Set(kept.map(({ problem }) => problem))];
  const namesWith = (problem: string) => kept.filter((each) => each.problem === problem).map(({ person }) => person);
  return problems.map((problem) => `${nameList.format(namesWith(problem).map(firstName))}: ${problem}`).join(' ');
}
