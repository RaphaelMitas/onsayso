import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { nameOf } from './present';
import { refuse } from './refuse';
import { tell } from './tell';
import { activeAdmins, isOnlyAdmin, log } from './viewer';

export async function pauseForNewComputer(ctx: MutationCtx, by: Doc<'people'>, tools: Doc<'tools'>[]) {
  for (const { _id: toolId, status } of tools) {
    await ctx.db.patch('tools', toolId, {
      newComputer: { by: by._id, at: Date.now() },
      status: status === 'active' ? 'paused' : status,
    });
    const detail = 'Paused, because a new command can bring it to another computer';
    await log(ctx, { kind: 'tool.changed', actorId: by._id, toolId, detail });
  }
}

export async function tellOfNewComputer(
  ctx: MutationCtx,
  { by, office, tools }: { by: Id<'people'>; office: string; tools: Doc<'tools'>[] },
) {
  const owners = await Promise.all(tools.map(({ ownerId }) => ctx.db.get('people', ownerId)));
  const people = [...owners.filter((owner) => owner?.status === 'active'), ...(await activeAdmins(ctx))];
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

async function mayTurnOn(ctx: QueryCtx, person: Doc<'people'>, { newComputer, ownerId }: Doc<'tools'>) {
  return person._id !== newComputer?.by || (ownerId === person._id && (await isOnlyAdmin(ctx, person)));
}

export async function newComputerCard(ctx: QueryCtx, person: Doc<'people'>, tool: Doc<'tools'>) {
  if (!tool.newComputer) return null;
  const { by } = tool.newComputer;
  return {
    by: by === person._id ? 'You' : ((await nameOf(ctx, by)) ?? 'An admin'),
    at: tool.newComputer.at,
    isShared: await isShared(ctx, tool),
    mayTurnOn: await mayTurnOn(ctx, person, tool),
  };
}

export async function requireLook(ctx: QueryCtx, person: Doc<'people'>, tool: Doc<'tools'>) {
  if (!tool.newComputer) return;
  if (!(await mayTurnOn(ctx, person, tool))) {
    refuse(`You made the new command, so someone else has to turn ${tool.name} on: its owner or another admin.`);
  }
  if (!(await isShared(ctx, tool))) refuse(`The new computer does not share ${tool.name} yet.`);
}
