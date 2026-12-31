import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { nameOf } from './present';
import { refuse } from './refuse';
import { tell } from './tell';
import { activeAdmins, isLately, isOnlyAdmin, log, SETTLED_MS } from './viewer';

const MAX_CHANGED = 100;

async function adminsUntilLately(ctx: QueryCtx) {
  const changed = await ctx.db
    .query('people')
    .withIndex('by_admin_change', (q) => q.gt('adminChangedAt', Date.now() - SETTLED_MS))
    .take(MAX_CHANGED);
  return changed.filter(({ isAdmin, status }) => !isAdmin || status !== 'active');
}

export async function pauseForNewComputer(ctx: MutationCtx, by: Doc<'people'>, tools: Doc<'tools'>[]) {
  for (const { _id: toolId, status } of tools) {
    await ctx.db.patch('tools', toolId, {
      newComputer: { by: by._id, at: Date.now() },
      status: status === 'draft' ? 'draft' : 'paused',
    });
    const detail = 'Paused, because a new command can bring it to another computer';
    await log(ctx, { kind: 'tool.changed', actorId: by._id, toolId, detail });
  }
}

export async function tellOfNewComputer(
  ctx: MutationCtx,
  { by, office, tools }: { by: Id<'people'>; office: string; tools: Doc<'tools'>[] },
) {
  const ownerIds = tools.flatMap(({ ownerId, handedOver }) =>
    handedOver && isLately(handedOver.at) ? [ownerId, handedOver.from] : [ownerId],
  );
  const owners = await Promise.all(ownerIds.map((id) => ctx.db.get('people', id)));
  const people = [...owners, ...(await activeAdmins(ctx)), ...(await adminsUntilLately(ctx))];
  const name = (await nameOf(ctx, by)) ?? 'An admin';
  await tell(
    ctx,
    people.filter((person) => person !== null),
    {
      subject: `${office} may run on another computer now, and its tools are off`,
      lines: [
        `${name} made a new command for the office connector ${office}, and a computer used it.`,
        'If you did not expect this, leave the tools off and ask. A wrong computer could read what is sent and give false answers.',
      ],
      quote: {
        label: 'These stay off until they are turned on again:',
        text: tools.map((tool) => tool.name).join('\n'),
      },
      button: { label: 'See your tools', path: '/' },
    },
  );
}

async function isShared(ctx: QueryCtx, { connectorId, slug }: Doc<'tools'>) {
  const connector = connectorId && (await ctx.db.get('connectors', connectorId));
  if (!connector || connector.revoked || connector.keyUntil) return false;
  return connector.offers.some((offer) => offer.slug === slug);
}

async function whyNot(ctx: QueryCtx, person: Doc<'people'>, { name, newComputer, ownerId, handedOver }: Doc<'tools'>) {
  const isAdmin = person.isAdmin && !isLately(person.adminChangedAt);
  const isOwner = ownerId === person._id && !isLately(handedOver?.at);
  if (!isAdmin && !isOwner) {
    return `Your right to run ${name} is less than a day old. Until then, someone who had it before has to turn it on.`;
  }
  if (person._id !== newComputer?.by) return null;
  const isAlone = isAdmin && isOwner && (await isOnlyAdmin(ctx, person)) && (await adminsUntilLately(ctx)).length === 0;
  return isAlone ? null : `You made the new command, so its owner or another admin has to turn ${name} on.`;
}

export async function newComputerCard(ctx: QueryCtx, person: Doc<'people'>, tool: Doc<'tools'>) {
  if (!tool.newComputer) return null;
  const { by, at } = tool.newComputer;
  return {
    by: by === person._id ? 'You' : ((await nameOf(ctx, by)) ?? 'An admin'),
    at,
    isShared: await isShared(ctx, tool),
    whyNot: await whyNot(ctx, person, tool),
  };
}

export async function requireMayTurnOn(ctx: QueryCtx, person: Doc<'people'>, tool: Doc<'tools'>) {
  if (!tool.newComputer) return;
  const problem = await whyNot(ctx, person, tool);
  if (problem) refuse(problem);
  if (!(await isShared(ctx, tool))) refuse(`The new computer does not share ${tool.name} yet.`);
}
