import type { Doc, Id } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import { activePeople, grantsOn, levelsWith, newRoster } from './access';
import { reached } from './counts';
import { needsAdmin } from './viewer';
import { actionsOf, visibleTools } from '../tools';
import { subjectCard } from './present';
import { localGroups } from './successors';

const MAX_REQUESTS = 500;
const MAX_TOOLS = 500;
const MAX_CHOICES = 1000;

export async function stuckRequests(ctx: QueryCtx) {
  const waiting = await ctx.db
    .query('requests')
    .withIndex('by_status', (q) => q.eq('status', 'waiting'))
    .take(MAX_REQUESTS);
  const stuck = await Promise.all(
    waiting.map(async (request) => {
      const tool = await ctx.db.get('tools', request.toolId);
      return tool?.status === 'active' && (await needsAdmin(ctx, request, tool));
    }),
  );
  return stuck.filter(Boolean).length;
}

export async function withoutOwner(ctx: QueryCtx) {
  const active = new Set((await activePeople(ctx)).map((person) => person._id));
  return {
    tools: (await ctx.db.query('tools').take(MAX_TOOLS)).filter((tool) => !active.has(tool.ownerId)),
    groups: (await localGroups(ctx)).filter(({ managerId }) => !(managerId && active.has(managerId))),
  };
}

async function changesIn(ctx: QueryCtx, tool: Doc<'tools'>) {
  return (await actionsOf(ctx, tool._id)).filter((action) => action.enabled && action.level === 'change');
}

export async function changeRules(ctx: QueryCtx) {
  const tools = await Promise.all((await visibleTools(ctx)).map((tool) => changesIn(ctx, tool)));
  const actions = tools.flat();
  const count = (check: Doc<'actions'>['check']) => actions.filter((action) => action.check === check).length;
  return {
    tools: tools.filter((changes) => changes.length > 0).length,
    actions: actions.length,
    run: count('run'),
    ask: count('ask'),
    always: count('always'),
    people: count('people'),
  };
}

async function switchedOff(ctx: QueryCtx, { toolId, name, check }: Doc<'actions'>, able: ReadonlySet<Id<'people'>>) {
  if (check !== 'ask') return null;
  const choices = await ctx.db
    .query('agentSettings')
    .withIndex('by_action', (q) => q.eq('toolId', toolId).eq('key', name).eq('choice', 'run'))
    .take(MAX_CHOICES);
  const people = new Set(choices.map(({ personId }) => personId).filter((id) => able.has(id)));
  return reached(people.size, able.size);
}

export async function whoMayChange(ctx: QueryCtx, tools: Doc<'tools'>[]) {
  const roster = await newRoster(ctx);
  const rows = tools.map(async (tool) => {
    const actions = await changesIn(ctx, tool);
    const grants = (await grantsOn(ctx, tool._id)).filter((grant) => grant.level === 'change');
    const able = new Set((await levelsWith(ctx, grants, roster)).keys());
    const shared = grants.filter((grant) => grant.subject.type !== 'person');
    const groups: { id: Id<'groups'> | null; name: string; size: number }[] = await Promise.all(
      shared.map(async ({ subject }) => {
        const { name, size } = await subjectCard(ctx, subject, roster);
        return { id: subject.type === 'group' ? subject.id : null, name, size };
      }),
    );
    return {
      slug: tool.slug,
      name: tool.name,
      people: able.size,
      byName: (
        await levelsWith(
          ctx,
          grants.filter((grant) => grant.subject.type === 'person'),
          roster,
        )
      ).size,
      groups: groups.sort((a, b) => b.size - a.size),
      actions: await Promise.all(
        actions.map(async (action) => ({
          id: action._id,
          title: action.title,
          check: action.check,
          switchedOff: await switchedOff(ctx, action, able),
        })),
      ),
    };
  });
  return (await Promise.all(rows))
    .filter(({ actions }) => actions.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}
