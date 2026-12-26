import type { Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import type { demoCounts } from './demoCompany';
import { monthBefore } from './months';

export async function fillCounts(
  ctx: MutationCtx,
  { month, counts, personIds }: { month: string; counts: typeof demoCounts; personIds: Id<'people'>[] },
) {
  for (const [ago, topics] of counts.entries()) {
    for (const [topic, numbers] of Object.entries(topics)) {
      for (const [name, count] of Object.entries<number>(numbers)) {
        await ctx.db.insert('counts', { month: monthBefore(month, ago), key: `${topic}.${name}`, count });
      }
    }
  }
  const { people } = counts[0];
  for (const [index, personId] of personIds.entries()) {
    const did = (['use', 'agent', 'change', 'yes'] as const).filter((deed) => index < people[deed]);
    await ctx.db.insert('monthSeen', { month, personId, did });
  }
}
