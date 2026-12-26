import type { Doc } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import { newRoster, peopleIn } from './access';
import { countsOf, endingsIn, halfAnsweredWithin, PILOT, reached } from './counts';
import { nameOf } from './present';
import type { Settings } from './settings';
import { loadSettings } from './settings';

const DAY = 24 * 60 * 60_000;
const MAX_FINISHED = 5;
export const PILOT_DAYS = 30;
export const PILOT_TOOLS = 3;

type Pilot = NonNullable<Settings['pilot']>;

const daysBetween = (from: number, to: number) => Math.max(1, Math.ceil((to - from) / DAY));

export async function pilotFacts(ctx: QueryCtx, { groupId, toolIds, startedAt }: Pilot) {
  const group = await ctx.db.get('groups', groupId);
  const tools = (await Promise.all(toolIds.map((id) => ctx.db.get('tools', id)))).filter((tool) => tool !== null);
  const { size } = await peopleIn(ctx, { type: 'group', id: groupId }, await newRoster(ctx));
  const counts = await countsOf(ctx, PILOT);
  return {
    groupId,
    groupName: group?.name ?? 'Removed group',
    people: size,
    tools: tools.map(({ slug, name }) => ({ slug, name })),
    startedAt,
    joined: reached(counts.get('people.agent'), size),
    answered: halfAnsweredWithin([counts]),
    changes: endingsIn([counts]),
  };
}

export async function runningPilot(ctx: QueryCtx, now: number) {
  const { pilot } = await loadSettings(ctx);
  if (!pilot) return null;
  const days = daysBetween(pilot.startedAt, now);
  return { ...(await pilotFacts(ctx, pilot)), days, isOver: days > PILOT_DAYS };
}

export async function finishedCard(ctx: QueryCtx, { _id, _creationTime, endedBy, ...pilot }: Doc<'pilots'>) {
  return {
    ...pilot,
    id: _id,
    days: daysBetween(pilot.startedAt, pilot.endedAt),
    endedBy: await nameOf(ctx, endedBy),
  };
}

export async function finishedPilots(ctx: QueryCtx, since = 0) {
  const pilots = await ctx.db
    .query('pilots')
    .withIndex('by_end', (q) => q.gte('endedAt', since))
    .order('desc')
    .take(MAX_FINISHED);
  return await Promise.all(pilots.map((pilot) => finishedCard(ctx, pilot)));
}
