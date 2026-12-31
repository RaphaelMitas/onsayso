import type { Doc } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import { actionsOf, visibleTools } from '../tools';
import type { Level } from './access';
import { accessOf, levelIn, ruleFor } from './access';
import { choiceFor } from './agentChoice';
import { connectedSince } from './connectedApps';
import type { Agent } from './gateway';
import { toolsThenTables } from './tableWords';

const MAX_PAUSED = 500;
const MAX_CHOICES = 1000;
const MOST_LISTED = { tools: Infinity, tables: 5 };
export const BUILT_IN = ['find_tools', 'request_access', 'wait_for', 'run_action'];

export type AgentAction = {
  tool: Doc<'tools'>;
  action: Doc<'actions'>;
  held: Level | null;
  name: string;
  rule: ReturnType<typeof ruleFor>;
  usable: boolean;
};
export type AgentTool = { tool: Doc<'tools'>; held: Level | null; actions: AgentAction[] };

export function agentName(tool: Doc<'tools'>, action: Doc<'actions'>) {
  return `${tool.slug}_${action.name}`;
}

export async function toolsForAgent(
  ctx: QueryCtx,
  { person, agent, tools }: { person: Doc<'people'>; agent?: Agent; tools: Doc<'tools'>[] },
): Promise<AgentTool[]> {
  const access = await accessOf(ctx, person);
  const settings = await ctx.db
    .query('agentSettings')
    .withIndex('by_person', (q) => q.eq('personId', person._id))
    .take(MAX_CHOICES);
  const caller = agent && { agent, connectedSince: await connectedSince(ctx, person._id, agent) };
  return await Promise.all(
    tools.map(async (tool) => {
      const held = levelIn(access.get(tool._id));
      const choices = settings.filter(({ toolId }) => toolId === tool._id);
      const actions = (await actionsOf(ctx, tool._id)).map((action): AgentAction => {
        const chosen = choices.filter(({ key }) => key === action.name);
        const rule = ruleFor({ tool, action, held, choice: choiceFor(chosen, caller) });
        return { tool, action, held, name: agentName(tool, action), rule, usable: rule === 'run' || rule === 'ask' };
      });
      return { tool, held, actions: actions.filter(({ name }) => !BUILT_IN.includes(name)) };
    }),
  );
}

export async function usableActions(ctx: QueryCtx, person: Doc<'people'>, agent: Agent) {
  const access = await accessOf(ctx, person);
  const held = (await visibleTools(ctx)).filter(({ _id }) => access.has(_id));
  const tools = await toolsForAgent(ctx, { person, agent, tools: held });
  const seen = new Set<string>();
  return toolsThenTables(person, tools, MOST_LISTED)
    .flatMap(({ actions }) => actions)
    .filter(({ name, usable }) => usable && !seen.has(name) && seen.add(name));
}

export async function findAction(
  ctx: QueryCtx,
  { person, agent }: { person: Doc<'people'>; agent: Agent },
  name: string,
) {
  const paused = await ctx.db
    .query('tools')
    .withIndex('by_status', (q) => q.eq('status', 'paused'))
    .take(MAX_PAUSED);
  const tools = [...(await visibleTools(ctx)), ...paused].filter((tool) => name.startsWith(`${tool.slug}_`));
  const called = (await toolsForAgent(ctx, { person, agent, tools }))
    .flatMap(({ actions }) => actions)
    .filter((each) => each.name === name);
  return called.find(({ usable }) => usable) ?? called.at(0);
}
