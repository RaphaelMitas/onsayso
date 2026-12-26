import type { Doc } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import { isUsed } from '../requests';
import { grantOf } from './access';
import { levelWords } from './describe';
import { firstName, nameOf, subjectName } from './present';
import { receiptOf } from './receipt';
import { isForAsker, keptAttempt, passOf } from './requestFacts';

const MAX_DECIDED = 200;

async function endedWords(ctx: QueryCtx, request: Doc<'requests'>) {
  const { status, openedFor, toolId, takenBack } = request;
  if (status === 'declined') return '';
  if (takenBack) return ` Taken back by ${await nameOf(ctx, takenBack.by)}, not used.`;
  if ((await passOf(ctx, request)) === 'gone') return ' It ended before it was used.';
  const isClosed = openedFor !== undefined && (await grantOf(ctx, toolId, openedFor)) === null;
  return `${(await isUsed(ctx, request)) ? ' Used.' : ' Not used yet.'}${isClosed ? ' Closed again since.' : ''}`;
}

async function whatWords(ctx: QueryCtx, request: Doc<'requests'>, tool: Doc<'tools'> | null) {
  const attempt = await keptAttempt(ctx, request);
  const isAttempt = attempt && (request.openedOnce || request.status === 'declined');
  if (!isAttempt) return levelWords[request.openedLevel ?? request.level];
  const became = await receiptOf(ctx, request);
  return tool?.logInputs
    ? (became?.label ?? attempt.label)
    : ((await ctx.db.get('actions', attempt.actionId))?.title ?? attempt.label);
}

async function answerRow(ctx: QueryCtx, request: Doc<'requests'>) {
  const tool = await ctx.db.get('tools', request.toolId);
  const person = await ctx.db.get('people', request.personId);
  const name = person?.name ?? 'Someone who left';
  const what = await whatWords(ctx, request, tool);
  const inTool = tool?.name ?? 'a tool';
  const did =
    request.status === 'declined'
      ? `declined ${inTool} for ${name}`
      : request.openedOnce
        ? `allowed ${name} once, in ${inTool}`
        : `opened ${inTool} for ${request.openedFor ? await subjectName(ctx, request.openedFor) : name} until you close it`;
  return {
    id: request._id,
    forAsker: person && isForAsker(request, person) ? name : null,
    words: `${await nameOf(ctx, request.decidedBy)} ${did}: ${what}.${await endedWords(ctx, request)}`,
  };
}

export async function whileAway(ctx: QueryCtx, owner: Doc<'people'>, since: number) {
  const requests = await ctx.db
    .query('requests')
    .withIndex('by_decided_for', (q) => q.eq('decidedFor', owner._id).gte('decidedAt', since))
    .take(MAX_DECIDED);
  if (requests.length === 0) return null;
  const once = requests.filter((request) => request.openedOnce).length;
  const declined = requests.filter((request) => request.status === 'declined').length;
  const opened = requests.length - once - declined;
  const deciders = [...new Set(requests.map((request) => request.decidedBy))];
  const names = await Promise.all(deciders.map((id) => nameOf(ctx, id)));
  const counts = [
    ...(opened > 0 ? [`opened ${opened}`] : []),
    ...(once > 0 ? [`allowed ${once} once`] : []),
    ...(declined > 0 ? [`declined ${declined}`] : []),
  ];
  const parts = new Intl.ListFormat('en-GB');
  return {
    did: `${parts.format(names.map((name) => firstName(name ?? 'someone')))} ${parts.format(counts)}`,
    rows: (await Promise.all(requests.map((request) => answerRow(ctx, request)))).sort(
      (a, b) => Number(b.forAsker !== null) - Number(a.forAsker !== null),
    ),
  };
}

export type WhileAway = NonNullable<Awaited<ReturnType<typeof whileAway>>>;
