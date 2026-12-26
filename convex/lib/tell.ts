import { internal } from '../_generated/api';
import type { Doc } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { batches } from './batches';
import type { Mail } from './email';
import { activeAdmins } from './viewer';

const MAX_RECIPIENTS = 50;
const MAX_TOOLS = 500;

export async function tell(ctx: MutationCtx, people: Doc<'people'>[], message: Omit<Mail, 'to'>) {
  const emails = [...new Set(people.map((person) => person.email))];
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
