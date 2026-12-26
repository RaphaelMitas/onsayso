import type { Doc } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import { firstName, nameOf, subjectName } from './present';

const MAX_DECIDED = 200;

async function answerRow(ctx: QueryCtx, request: Doc<'requests'>) {
  const tool = (await ctx.db.get('tools', request.toolId))?.name ?? 'a tool';
  const person = (await nameOf(ctx, request.personId)) ?? '';
  const did =
    request.status === 'declined'
      ? `declined ${tool}`
      : request.openedOnce
        ? `allowed one action in ${tool}`
        : `opened ${tool}`;
  const who = request.openedFor ? await subjectName(ctx, request.openedFor) : person;
  return { id: request._id, words: `${await nameOf(ctx, request.decidedBy)} ${did} for ${who}` };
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
    rows: await Promise.all(requests.map((request) => answerRow(ctx, request))),
  };
}

export type WhileAway = NonNullable<Awaited<ReturnType<typeof whileAway>>>;
