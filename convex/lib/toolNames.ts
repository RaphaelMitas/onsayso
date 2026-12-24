import type { Doc } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import { actionsOf, visibleTools } from '../tools';
import { accessOf, levelIn, ruleFor } from './access';

const MAX_PAUSED = 500;
const MAX_CHOICES = 1000;
export const BUILT_IN = ['find_tools', 'request_access', 'wait_for', 'run_action'];

export function agentName(tool: Doc<'tools'>, action: Doc<'actions'>) {
  return `${tool.slug}_${action.name}`;
}

export async function toolsForAgent(ctx: QueryCtx, person: Doc<'people'>, tools: Doc<'tools'>[]) {
  const access = await accessOf(ctx, person);
  const settings = await ctx.db
    .query('agentSettings')
    .withIndex('by_person', (q) => q.eq('personId', person._id))
    .take(MAX_CHOICES);
  const choices = new Map(settings.map(({ toolId, key, choice }) => [`${toolId} ${key}`, choice]));
  return await Promise.all(
    tools.map(async (tool) => {
      const held = levelIn(access.get(tool._id));
      const actions = (await actionsOf(ctx, tool._id)).map((action) => {
        const rule = ruleFor({ tool, action, held, choice: choices.get(`${tool._id} ${action.name}`) });
        return { tool, action, name: agentName(tool, action), usable: rule === 'run' || rule === 'ask' };
      });
      return { tool, held, actions: actions.filter(({ name }) => !BUILT_IN.includes(name)) };
    }),
  );
}

export async function usableActions(ctx: QueryCtx, person: Doc<'people'>) {
  const actions = (await toolsForAgent(ctx, person, await visibleTools(ctx))).flatMap((each) => each.actions);
  const seen = new Set<string>();
  return actions.filter(({ name, usable }) => usable && !seen.has(name) && seen.add(name));
}

export async function findAction(ctx: QueryCtx, person: Doc<'people'>, name: string) {
  const paused = await ctx.db
    .query('tools')
    .withIndex('by_status', (q) => q.eq('status', 'paused'))
    .take(MAX_PAUSED);
  const tools = [...(await visibleTools(ctx)), ...paused].filter((tool) => name.startsWith(`${tool.slug}_`));
  const found = (await toolsForAgent(ctx, person, tools)).flatMap((each) => each.actions);
  const called = found.filter((each) => each.name === name);
  return called.find(({ usable }) => usable) ?? called.at(0);
}
