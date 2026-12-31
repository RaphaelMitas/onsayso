import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { requestDecided, selfGain } from '../notify';
import type { Level, Subject } from './access';
import { accessOf, covers, grantOf, levelIn, newRoster, peopleIn } from './access';
import { countYes } from './counts';
import { levelWords } from './describe';
import { endingLostPasses } from './passes';
import { subjectName } from './present';
import { refuse } from './refuse';
import { forgetAttemptLater } from './requestFacts';
import { tellSharedGain } from './tell';
import { isOnlyAdmin, log } from './viewer';

export const MAX_REQUESTS = 200;
const MIN_COMPANY = 3;

export async function isCompany(ctx: QueryCtx, people: Iterable<Id<'people'>>) {
  let known = 0;
  for (const id of people) {
    const person = await ctx.db.get('people', id);
    if (person?.subject !== undefined || person?.directoryUserId !== undefined) known += 1;
    if (known >= MIN_COMPANY) return true;
  }
  return false;
}

export async function selfGainRule(ctx: QueryCtx, actor: Doc<'people'>, who: Subject) {
  const isShared =
    who.type === 'everyone' ||
    (who.type === 'group' && (await isCompany(ctx, await peopleIn(ctx, who, await newRoster(ctx)))));
  if (actor.isAdmin && isShared) return 'shared';
  return (await isOnlyAdmin(ctx, actor)) ? 'alone' : 'refused';
}

export async function requireSelfGain(ctx: QueryCtx, actor: Doc<'people'>, who: Subject) {
  const rule = await selfGainRule(ctx, actor, who);
  if (rule === 'refused') refuseSelfGain();
  return rule;
}

type Granting = {
  actor: Doc<'people'>;
  toolId: Id<'tools'>;
  who: Subject;
  level: Level | null;
  requestId?: Id<'requests'>;
};

export async function setGrant(ctx: MutationCtx, granting: Granting) {
  const { toolId, who } = granting;
  const isAffected = (pass: Doc<'passes'>) =>
    pass.toolId === toolId && (who.type !== 'person' || who.id === pass.personId);
  await endingLostPasses(ctx, async () => await writeGrant(ctx, granting), isAffected);
}

async function writeGrant(ctx: MutationCtx, { actor, toolId, who, level: wanted, requestId }: Granting) {
  const existing = await grantOf(ctx, toolId, who);
  if (wanted === null) {
    if (existing) await ctx.db.delete('grants', existing._id);
    return;
  }
  if (existing?.level === wanted) return;
  const selfApproved = existing?.openedBy === actor._id ? existing.selfApproved : undefined;
  const change = { level: wanted, openedBy: actor._id, selfApproved, requestId };
  const isForOther = who.type === 'person' && who.id !== actor._id;
  const before = isForOther ? null : levelIn((await accessOf(ctx, actor)).get(toolId));
  const grantId = existing?._id ?? (await ctx.db.insert('grants', { toolId, subject: who, ...change }));
  if (existing) await ctx.db.patch('grants', existing._id, change);
  if (isForOther) {
    await closeAnswered(ctx, await waitingOf(ctx, who.id, toolId), actor._id);
    return;
  }
  const after = levelIn((await accessOf(ctx, actor)).get(toolId));
  if (after !== null && !covers(before, after)) {
    const isShared = (await requireSelfGain(ctx, actor, who)) === 'shared';
    await ctx.db.patch('grants', grantId, { selfApproved: true });
    const others = who.type === 'everyone' ? 'everyone' : await subjectName(ctx, who);
    const how = isShared ? `opened this for ${others} and got it too` : 'opened this for themselves, as the only admin';
    const detail = `${actor.name} ${how}: ${levelWords[after]}`;
    await log(ctx, { kind: 'access.opened', actorId: actor._id, personId: actor._id, toolId, detail });
    const tool = await ctx.db.get('tools', toolId);
    if (tool && isShared) await tellSharedGain(ctx, { actor, tool, detail });
    else await selfGain(ctx, { actor, toolId, detail });
  }
  await closeAnswered(ctx, await waitingOn(ctx, toolId), actor._id);
}

function refuseSelfGain(): never {
  refuse("You can't open a tool for yourself. Ask the owner or another admin.");
}

export async function allowSelfGain(ctx: QueryCtx, actor: Doc<'people'>) {
  if (!(await isOnlyAdmin(ctx, actor))) refuseSelfGain();
}

export async function passSelfGain(
  ctx: MutationCtx,
  gain: { actor: Doc<'people'>; toolId: Id<'tools'>; detail: string },
) {
  if (covers(levelIn((await accessOf(ctx, gain.actor)).get(gain.toolId)), 'change')) return;
  await allowSelfGain(ctx, gain.actor);
  await selfGain(ctx, gain);
}

export async function openForOwner(
  ctx: MutationCtx,
  args: { actor: Doc<'people'>; owner: Doc<'people'>; toolId: Id<'tools'>; hasOwnAccount: boolean; level: Level },
) {
  const { actor, owner, toolId, hasOwnAccount, level } = args;
  const isSelf = actor._id === owner._id;
  const who = { type: 'person' as const, id: owner._id };
  if (isSelf && hasOwnAccount) {
    await ctx.db.insert('grants', { toolId, subject: who, level, openedBy: actor._id });
  } else if (!isSelf || (await isOnlyAdmin(ctx, actor))) {
    await setGrant(ctx, { actor, toolId, who, level });
  }
  return (await accessOf(ctx, owner)).has(toolId);
}

export async function waitingOn(ctx: QueryCtx, toolId: Id<'tools'>) {
  return await ctx.db
    .query('requests')
    .withIndex('by_tool', (q) => q.eq('toolId', toolId).eq('status', 'waiting'))
    .take(MAX_REQUESTS);
}

export async function waitingOf(ctx: QueryCtx, personId: Id<'people'>, toolId?: Id<'tools'>) {
  const requests = await ctx.db
    .query('requests')
    .withIndex('by_decision', (q) => q.eq('personId', personId).eq('status', 'waiting'))
    .order('desc')
    .take(MAX_REQUESTS);
  return requests.filter((request) => toolId === undefined || request.toolId === toolId);
}

export async function closeUndecided(ctx: MutationCtx, request: Doc<'requests'>, detail: string, note?: string) {
  const { _id, personId, toolId } = request;
  const decidedAt = Date.now();
  await ctx.db.patch('requests', _id, { status: 'withdrawn', decidedAt, note });
  await log(ctx, { kind: 'request.withdrawn', actorId: personId, toolId, detail });
  await forgetAttemptLater(ctx, _id, decidedAt);
}

export async function approve(
  ctx: MutationCtx,
  requestId: Id<'requests'>,
  how: { decidedBy: Id<'people'>; openedFor: Subject; openedLevel: Level },
) {
  const decidedAt = Date.now();
  const untold = { seenAt: undefined, agentToldAt: undefined };
  await ctx.db.patch('requests', requestId, { status: 'approved', decidedAt, ...untold, ...how });
  await countYes(ctx, requestId, decidedAt);
  await forgetAttemptLater(ctx, requestId, decidedAt);
  await requestDecided(ctx, requestId);
}

export async function closeAnswered(ctx: MutationCtx, waiting: Doc<'requests'>[], actorId?: Id<'people'>) {
  for (const { _id, personId, toolId, level, beyondLimit } of waiting) {
    if (beyondLimit) continue;
    const person = await ctx.db.get('people', personId);
    const tool = await ctx.db.get('tools', toolId);
    if (!person || tool?.status !== 'active') continue;
    const path = (await accessOf(ctx, person)).get(toolId)?.find((each) => covers(each.level, level));
    if (!path) continue;
    const decidedBy = actorId ?? path.openedBy;
    await approve(ctx, _id, { decidedBy, openedFor: path.subject, openedLevel: path.level });
    const detail = `Answered the request of ${person.name}, who can now ${levelWords[path.level]}`;
    await log(ctx, { kind: 'request.approved', actorId: decidedBy, personId, toolId, detail });
  }
}
