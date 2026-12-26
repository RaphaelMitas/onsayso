import type { Doc } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import { matches } from './matching';

const PER_SEARCH = 100;
const MAX_INVITED = 1000;
const INVITED_LONG_AGO = 3 * 24 * 60 * 60_000;

type Find = { text: string; limit: number; withPaused?: boolean };

export async function neverSignedIn(ctx: QueryCtx, now: number) {
  const people = await ctx.db
    .query('people')
    .withIndex('by_subject', (q) => q.eq('subject', undefined).lt('_creationTime', now - INVITED_LONG_AGO))
    .take(MAX_INVITED);
  return people.filter((person) => person.status === 'active' && person.directoryUserId === undefined);
}

export async function findPeople(ctx: QueryCtx, { text, limit, withPaused = false }: Find) {
  const people = () => ctx.db.query('people');
  if (!text.trim()) {
    return withPaused
      ? await people().withIndex('by_name').take(limit)
      : await people()
          .withIndex('by_status', (q) => q.eq('status', 'active'))
          .take(limit);
  }
  const found = await Promise.all([
    people()
      .withSearchIndex('search_name', (q) => q.search('name', text))
      .take(PER_SEARCH),
    people()
      .withSearchIndex('search_email', (q) => q.search('email', text))
      .take(PER_SEARCH),
    people()
      .withSearchIndex('search_team', (q) => q.search('team', text))
      .take(PER_SEARCH),
  ]);
  const unique = new Map<string, Doc<'people'>>(found.flat().map((person) => [person._id, person]));
  return [...unique.values()]
    .filter((person) => withPaused || person.status === 'active')
    .filter((person) => matches(text, person.name, person.email, person.team))
    .slice(0, limit);
}
