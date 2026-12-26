import type { Doc } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { nameOf } from './present';
import { refuse } from './refuse';
import { loadSettings } from './settings';
import { tell } from './tell';

export const VIEW_MS = 30 * 60_000;
const MAX_REASON = 300;
const MAX_WAITING = 50;

export function reasonFrom(text: string, missing: string) {
  return text.trim().slice(0, MAX_REASON) || refuse(missing);
}

export async function namedGuardian(ctx: QueryCtx) {
  const { recordGuardianId } = await loadSettings(ctx);
  return recordGuardianId ? await ctx.db.get('people', recordGuardianId) : null;
}

export async function guardianFor(ctx: QueryCtx, viewer: Doc<'people'>) {
  const guardian = await namedGuardian(ctx);
  if (!guardian) return null;
  if (guardian._id === viewer._id) {
    refuse('You are the one who agrees when others look, so you can’t look yourself.');
  }
  if (guardian.status !== 'active') {
    refuse(
      `${guardian.name} has to agree first, but is not active here. An admin has to name someone else in Settings.`,
    );
  }
  return guardian;
}

export async function askGuardian(ctx: MutationCtx, guardian: Doc<'people'>, asker: Doc<'people'>, what: string) {
  await tell(ctx, [guardian], {
    subject: `${asker.name} needs your agreement`,
    lines: [`${asker.name} wants to ${what}.`, 'It stays closed until you agree.'],
    button: { label: 'See what it is about', path: '/agree' },
  });
}

export async function waitingViews(ctx: QueryCtx) {
  const views = await ctx.db
    .query('recordViews')
    .withIndex('by_status', (q) => q.eq('status', 'waiting'))
    .take(MAX_WAITING);
  return views.filter((view) => !view.agreedBy);
}

export async function waitingSearches(ctx: QueryCtx) {
  const searches = await ctx.db
    .query('toolSearches')
    .withIndex('by_status', (q) => q.eq('status', 'waiting'))
    .take(MAX_WAITING);
  return searches.filter((search) => !search.agreedBy);
}

type Ask = Pick<Doc<'recordViews'> | Doc<'toolSearches'>, 'status' | 'agreedBy'>;

export async function askState(ctx: QueryCtx, { status, agreedBy }: Ask) {
  if (status !== 'waiting' && status !== 'declined') return { is: 'open' as const, by: null };
  const { recordGuardianId } = await loadSettings(ctx);
  const by = await nameOf(ctx, agreedBy ?? recordGuardianId);
  if (status === 'declined') return { is: 'declined' as const, by };
  return { is: agreedBy ? ('agreed' as const) : ('waiting' as const), by };
}
