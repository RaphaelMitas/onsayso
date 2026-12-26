import type { ObjectType } from 'convex/values';
import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import type { MutationCtx, QueryCtx } from './_generated/server';
import type { Doc } from './_generated/dataModel';
import type { Level, Subject } from './lib/access';
import { covers, grantsOn, levelsWith, newRoster, peopleIn, sameSubject } from './lib/access';
import { levelWords } from './lib/describe';
import { selfGainRule, setGrant } from './lib/openAccess';
import { subjectCard } from './lib/present';
import { refuse } from './lib/refuse';
import { log, requireToolRunner } from './lib/viewer';
import { level, subject } from './schema';

const change = { toolId: v.id('tools'), subject, level: v.union(level, v.null()) };

export async function assertGrantable(ctx: QueryCtx, tool: Doc<'tools'>, who: Subject) {
  if (tool.status !== 'active') refuse('Turn this tool on first.');
  if (who.type !== 'person' && !tool.allowGroups)
    refuse(`${tool.name} can’t be opened for groups or everyone. Add each person by name.`);
  if (who.type === 'group' && (await ctx.db.get('groups', who.id))?.status !== 'active')
    refuse('This group no longer exists.');
  if (who.type === 'person' && (await ctx.db.get('people', who.id))?.status !== 'active')
    refuse('This person is no longer active.');
}

export const preview = query({
  args: change,
  handler: async (ctx, args) => {
    const { person: viewer } = await requireToolRunner(ctx, args.toolId);
    const roster = await newRoster(ctx);
    const grants = await grantsOn(ctx, args.toolId);
    const others = grants.filter((grant) => !sameSubject(grant.subject, args.subject));
    const next = args.level ? [...others, { subject: args.subject, level: args.level }] : others;
    const before = await levelsWith(ctx, grants, roster);
    const after = await levelsWith(ctx, next, roster);
    const affected = await peopleIn(ctx, args.subject, roster);
    const counts = { size: affected.size, gain: 0, lose: 0, keep: 0 };
    for (const id of affected) {
      const was: Level | null = before.get(id) ?? null;
      const will: Level | null = after.get(id) ?? null;
      if (will !== null && !covers(was, will)) counts.gain += 1;
      else if (was !== null && !covers(will, was)) counts.lose += 1;
      else if (was !== null) counts.keep += 1;
    }
    const own = after.get(viewer._id) ?? null;
    const gainsSelf = own !== null && !covers(before.get(viewer._id) ?? null, own);
    return { ...counts, forYou: gainsSelf ? await selfGainRule(ctx, viewer, args.subject) : null };
  },
});

export async function changeGrant(
  ctx: MutationCtx,
  { toolId, subject: who, level: wanted, why }: ObjectType<typeof change> & { why?: string },
) {
  const { person, tool } = await requireToolRunner(ctx, toolId);
  const existing = (await grantsOn(ctx, toolId)).find((grant) => sameSubject(grant.subject, who));
  if (wanted && !covers(existing?.level ?? null, wanted)) await assertGrantable(ctx, tool, who);
  await setGrant(ctx, { actor: person, toolId, who, level: wanted });
  const { name } = await subjectCard(ctx, who, await newRoster(ctx));
  const what = wanted ? `Opened for ${name}: ${levelWords[wanted]}` : `Closed for ${name}`;
  await log(ctx, {
    kind: wanted ? 'access.opened' : 'access.closed',
    actorId: person._id,
    toolId,
    personId: who.type === 'person' ? who.id : undefined,
    groupId: who.type === 'group' ? who.id : undefined,
    detail: why ? `${what}, ${why}` : what,
  });
}

export const set = mutation({
  args: change,
  handler: async (ctx, args) => await changeGrant(ctx, args),
});
