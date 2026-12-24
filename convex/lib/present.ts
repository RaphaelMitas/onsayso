import type { Doc, Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import type { Path, Roster, Subject } from './access';
import { peopleIn } from './access';

export function personCard(person: Doc<'people'>) {
  return { id: person._id, name: person.name, team: person.team ?? null, email: person.email };
}

export async function nameOf(ctx: QueryCtx, id: Id<'people'> | undefined) {
  if (!id) return null;
  return (await ctx.db.get('people', id))?.name ?? 'Someone who left';
}

export async function subjectCard(ctx: QueryCtx, who: Subject, roster: Roster) {
  const size = (await peopleIn(ctx, who, roster)).size;
  if (who.type === 'everyone') return { subject: who, name: 'Everyone', size, source: null };
  if (who.type === 'person') return { subject: who, name: (await nameOf(ctx, who.id)) ?? '', size, source: null };
  const group = await ctx.db.get('groups', who.id);
  return { subject: who, name: group?.name ?? 'Removed group', size, source: group?.source ?? null };
}

export async function reason(ctx: QueryCtx, path: Path) {
  const openedBy = await nameOf(ctx, path.openedBy);
  return {
    grantId: path.grantId,
    level: path.level,
    type: path.subject.type,
    name: path.label,
    included: path.included ?? null,
    openedBy,
    openedAt: path.openedAt,
  };
}
