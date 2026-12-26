import type { Doc, Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import type { Path, Roster, Subject } from './access';
import { peopleIn } from './access';

export function personCard(person: Doc<'people'>) {
  return { id: person._id, name: person.name, team: person.team ?? null, email: person.email };
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0];

export async function nameOf(ctx: QueryCtx, id: Id<'people'> | undefined) {
  if (!id) return null;
  return (await ctx.db.get('people', id))?.name ?? 'Someone who left';
}

export async function subjectName(ctx: QueryCtx, who: Subject) {
  if (who.type === 'everyone') return 'Everyone';
  if (who.type === 'person') return (await nameOf(ctx, who.id)) ?? '';
  return (await ctx.db.get('groups', who.id))?.name ?? 'Removed group';
}

export async function subjectCard(ctx: QueryCtx, who: Subject, roster: Roster) {
  const group = who.type === 'group' ? await ctx.db.get('groups', who.id) : null;
  return {
    subject: who,
    name: await subjectName(ctx, who),
    size: (await peopleIn(ctx, who, roster)).size,
    source: group?.source ?? null,
  };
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
