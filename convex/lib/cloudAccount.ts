import type { Doc, Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import { refuse } from './refuse';

export async function cloudAccountOf(ctx: QueryCtx, tool: Doc<'tools'>, personId: Id<'people'>) {
  if (tool.kind !== 'cloud' || !tool.toolkit) refuse(`${tool.name} is not a cloud app.`);
  const isShared = tool.account === 'shared';
  const holder = isShared ? undefined : personId;
  const account = await ctx.db
    .query('accounts')
    .withIndex('by_tool', (q) => q.eq('toolId', tool._id).eq('personId', holder))
    .first();
  return {
    slug: tool.slug,
    name: tool.name,
    toolkit: tool.toolkit,
    isShared,
    holder,
    userId: isShared ? `tool_${tool._id}` : personId,
    account: account && { id: account._id, externalId: account.externalId, status: account.status },
  };
}
