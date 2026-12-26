import type { Infer } from 'convex/values';
import { internal } from '../_generated/api';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { callStatus, deed } from '../schema';
import { groupsOf } from './access';
import { loadSettings } from './settings';
import { MIN_PEOPLE_FOR_DETAILS, monthOf } from './usage';

const MINUTE = 60_000;
const SETTLED_MS = 15 * MINUTE;
const MAX_KEYS = 200;
export const PILOT = 'pilot';

export const endings = ['confirmed', 'direct', 'stopped', 'expired', 'refused'] as const;
export type Ending = (typeof endings)[number];

const yesWithin = [15, 60, 240, 1440, 2880, 10_080, Infinity];
const yesKey = (minutes: number) => `yes.${minutes === Infinity ? 'later' : minutes}`;

export type Deed = Infer<typeof deed>;
export type MonthCounts = Map<string, number>;

export async function countsOf(ctx: QueryCtx, month: string): Promise<MonthCounts> {
  const rows = await ctx.db
    .query('counts')
    .withIndex('by_month', (q) => q.eq('month', month))
    .take(MAX_KEYS);
  return new Map(rows.map(({ key, count }) => [key, count]));
}

export async function deedsIn(ctx: QueryCtx, month: string, personId: Id<'people'>) {
  return await ctx.db
    .query('monthSeen')
    .withIndex('by_month', (q) => q.eq('month', month).eq('personId', personId))
    .unique();
}

type Counted = Pick<Doc<'calls'>, 'personId' | 'toolId'>;

export async function periodsOf(ctx: QueryCtx, { personId, toolId }: Counted, at: number) {
  const { pilot } = await loadSettings(ctx);
  const isInPilot =
    pilot?.toolIds.includes(toolId) && (await groupsOf(ctx, personId)).some(({ group }) => group._id === pilot.groupId);
  return isInPilot ? [monthOf(at), PILOT] : [monthOf(at)];
}

export async function countPerson(ctx: MutationCtx, call: Counted & Pick<Doc<'calls'>, 'door'>) {
  const { personId } = call;
  const did: Deed[] = call.door === 'agent' ? ['use', 'agent'] : ['use'];
  for (const month of await periodsOf(ctx, call, Date.now())) {
    const seen = await deedsIn(ctx, month, personId);
    if (did.every((each) => seen?.did.includes(each))) continue;
    await ctx.scheduler.runAfter(0, internal.counting.add, { month, personId, did });
  }
}

function endingOf(status: Infer<typeof callStatus>, confirmedAt?: number): Ending | null {
  if (status === 'stopped' || status === 'expired' || status === 'refused') return status;
  if (status === 'waiting' || status === 'running') return null;
  return confirmedAt === undefined ? 'direct' : 'confirmed';
}

export async function countEnding(
  ctx: MutationCtx,
  call: Counted & Pick<Doc<'calls'>, 'actionId' | 'door' | 'confirmedAt'>,
  status: Infer<typeof callStatus>,
) {
  const action = call.actionId && (await ctx.db.get('actions', call.actionId));
  const ending = endingOf(status, call.confirmedAt);
  if (!ending || call.door !== 'agent' || action?.level !== 'change') return;
  const { personId } = call;
  for (const month of await periodsOf(ctx, call, Date.now())) {
    await ctx.scheduler.runAfter(0, internal.counting.add, {
      month,
      personId,
      did: ['change'],
      key: `change.${ending}`,
    });
  }
}

export async function countYes(ctx: MutationCtx, requestId: Id<'requests'>, decidedAt: number) {
  await ctx.scheduler.runAfter(SETTLED_MS, internal.counting.yes, { requestId, decidedAt });
}

export function yesKeyFor(waitedMs: number) {
  return yesKey(yesWithin.find((minutes) => waitedMs <= minutes * MINUTE) ?? Infinity);
}

const enough = (count: number | undefined) => count !== undefined && count >= MIN_PEOPLE_FOR_DETAILS;

export const enoughDid = (counts: MonthCounts, did: Deed) => enough(counts.get(`people.${did}`));

export function endingsIn(months: MonthCounts[]) {
  const shown = months.filter((counts) => enoughDid(counts, 'change'));
  if (shown.length === 0) return null;
  const total = (ending: Ending) => shown.reduce((sum, counts) => sum + (counts.get(`change.${ending}`) ?? 0), 0);
  return {
    confirmed: total('confirmed'),
    direct: total('direct'),
    stopped: total('stopped'),
    expired: total('expired'),
    refused: total('refused'),
  };
}

export function halfAnsweredWithin(months: MonthCounts[]) {
  const shown = months.filter((counts) => enoughDid(counts, 'yes'));
  const answers = yesWithin.map((minutes) => ({
    minutes: minutes === Infinity ? null : minutes,
    count: shown.reduce((sum, counts) => sum + (counts.get(yesKey(minutes)) ?? 0), 0),
  }));
  const total = answers.reduce((sum, { count }) => sum + count, 0);
  if (total === 0) return null;
  const middle = answers.findIndex(
    (_, index) => answers.slice(0, index + 1).reduce((sum, { count }) => sum + count, 0) * 2 >= total,
  );
  return { minutes: answers[middle].minutes, count: total };
}

export function reached(counted: number | undefined, total: number) {
  const most = total - MIN_PEOPLE_FOR_DETAILS;
  if (!enough(counted) || !enough(most) || counted === undefined) return null;
  return { count: Math.min(counted, most), total, isAtLeast: counted > most };
}
