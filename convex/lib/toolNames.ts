import type { Doc, Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import { actionsOf, visibleTools } from '../tools';
import { accessOf, covers, levelIn } from './access';

const MAX_PAUSED = 500;
export const BUILT_IN = ['find_tools', 'request_access', 'wait_for', 'run_action'];

export function agentName(tool: Doc<'tools'>, action: Doc<'actions'>) {
  return `${tool.slug}_${action.name}`;
}

export type Named = { tool: Doc<'tools'>; action: Doc<'actions'>; name: string; open: boolean };

export async function namedActions(ctx: QueryCtx, personId: Id<'people'>, tools: Doc<'tools'>[]): Promise<Named[]> {
  const person = await ctx.db.get('people', personId);
  if (!person) return [];
  const access = await accessOf(ctx, person);
  const named = await Promise.all(
    tools.map(async (tool) => {
      const held = levelIn(access.get(tool._id));
      return (await actionsOf(ctx, tool._id)).map((action) => ({
        tool,
        action,
        name: agentName(tool, action),
        open: tool.status === 'active' && action.enabled && covers(held, action.level),
      }));
    }),
  );
  return named
    .flat()
    .filter(({ name }) => !BUILT_IN.includes(name))
    .sort((a, b) => Number(b.open) - Number(a.open));
}

export async function findAction(ctx: QueryCtx, personId: Id<'people'>, name: string) {
  const paused = await ctx.db
    .query('tools')
    .withIndex('by_status', (q) => q.eq('status', 'paused'))
    .take(MAX_PAUSED);
  const tools = [...(await visibleTools(ctx)), ...paused].filter((tool) => name.startsWith(`${tool.slug}_`));
  return (await namedActions(ctx, personId, tools)).find((candidate) => candidate.name === name);
}
