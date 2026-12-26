import { internal } from '../_generated/api';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { batches } from './batches';
import type { Mail } from './email';
import { activeAdmins } from './viewer';

const MAX_RECIPIENTS = 50;
const MAX_TOOLS = 500;

export async function tell(ctx: MutationCtx, people: Doc<'people'>[], message: Omit<Mail, 'to'>) {
  const emails = [...new Set(people.map(({ email }) => email))];
  const mails = batches(emails, MAX_RECIPIENTS).map((to) => ({ ...message, to }));
  if (mails.length > 0) await ctx.scheduler.runAfter(0, internal.notify.deliver, { mails });
}

export async function ownersAndAdmins(ctx: QueryCtx) {
  const ownerIds = new Set((await ctx.db.query('tools').take(MAX_TOOLS)).map((tool) => tool.ownerId));
  const owners = await Promise.all([...ownerIds].map((id) => ctx.db.get('people', id)));
  return [
    ...owners.filter((owner) => owner?.status === 'active').filter((owner) => owner !== null),
    ...(await activeAdmins(ctx)),
  ];
}

export async function otherAdmins(ctx: QueryCtx, except: Id<'people'>[]) {
  return (await activeAdmins(ctx)).filter((admin) => !except.includes(admin._id));
}

type SharedGain = { actor: Doc<'people'>; tool: Doc<'tools'>; detail: string; isOwnerTold?: boolean };

export async function tellSharedGain(ctx: MutationCtx, { actor, tool, detail, isOwnerTold = false }: SharedGain) {
  const owner = await ctx.db.get('people', tool.ownerId);
  const message = {
    subject: `${actor.name} opened ${tool.name} for others and got it too`,
    button: { label: 'See who can use it', path: `/tools/${tool.slug}?tab=people` },
  };
  const isOwnerAway = isOwnerTold || owner?.status !== 'active' || owner._id === actor._id;
  await tell(ctx, isOwnerAway ? [] : [owner], {
    ...message,
    lines: [`This is about ${tool.name}, which you own.`, `${detail}.`, 'If that is not right, you can close it.'],
  });
  await tell(ctx, await otherAdmins(ctx, [actor._id, tool.ownerId]), {
    ...message,
    lines: [`${detail}.`, 'Admins are told whenever another admin gets a tool this way.'],
  });
}
