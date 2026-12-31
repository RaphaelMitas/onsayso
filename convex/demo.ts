import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';
import { env, internalMutation, mutation, query } from './_generated/server';
import {
  DEMO_DOCK,
  DEMO_OFFICE,
  demoAttempt,
  demoChanges,
  demoCounts,
  demoEarlierUsage,
  demoGroups,
  demoPeople,
  demoPilot,
  demoRecords,
  demoRefunds,
  demoStatements,
  demoTimeBefore,
  demoTools,
  demoWishes,
} from './lib/demoCompany';
import { labelOf } from './lib/input';
import { fillCounts } from './lib/demoNumbers';
import { monthBefore } from './lib/months';
import { isPublicDemo, spendPublicDemo } from './lib/publicDemo';
import { refuse } from './lib/refuse';
import { saveSettings } from './lib/settings';
import { monthOf } from './lib/usage';
import schema from './schema';
import { toolCalled } from './tools';

const CLEAR_LIMIT = 4000;
const DAY = 24 * 60 * 60_000;
const BETWEEN_REFUNDS_MS = 40 * 60_000;
const FIRST_REFUND_RIDE = 87_400;
const SAME_MOMENT_MS = 1000;
const QUIET_MS = 20 * 60_000;
const OLD_MS = 6 * 60 * 60_000;
const tables = Object.keys(schema.tables) as (keyof typeof schema.tables)[];
const KEPT: typeof tables = ['connectors', 'pushKeys'];

function requireDemo() {
  if (!env.DEMO_JWKS) refuse('Demo mode is off.');
}

type Wiring = Pick<Doc<'tools'>, 'connectorId' | 'keyHash' | 'webUrl'>;

async function currentWiring(ctx: MutationCtx) {
  const tools = await ctx.db.query('tools').take(CLEAR_LIMIT);
  return new Map<string, Wiring>(
    tools.map(({ slug, connectorId, keyHash, webUrl }) => [slug, { connectorId, keyHash, webUrl }]),
  );
}

async function clear(ctx: MutationCtx) {
  for (const connector of await ctx.db.query('connectors').take(CLEAR_LIMIT)) {
    if (connector.name !== DEMO_OFFICE) await ctx.db.delete('connectors', connector._id);
  }
  for (const table of tables.filter((name) => !KEPT.includes(name))) {
    const rows = await ctx.db.query(table).take(CLEAR_LIMIT);
    await Promise.all(rows.map((row) => ctx.db.delete(table, row._id)));
  }
}

function pick<T>(map: Map<string, T>, key: string) {
  return map.get(key) ?? refuse(`The demo company has no "${key}".`);
}

async function fillRefunds(ctx: MutationCtx, action: Doc<'actions'>, personId: Id<'people'>) {
  const refunds = demoRefunds.flatMap(({ daysAgo, refunds: ofDay }) =>
    ofDay.split(', ').map((refund, index) => ({ refund, ago: daysAgo * DAY - index * BETWEEN_REFUNDS_MS })),
  );
  const insert = async ({ refund, ago }: (typeof refunds)[number], index: number) => {
    const [amount, ...rider] = refund.split(' ');
    const input = { ride: String(FIRST_REFUND_RIDE + index), rider: rider.join(' '), amount };
    await ctx.db.insert('calls', {
      personId,
      toolId: action.toolId,
      actionId: action._id,
      toolName: 'Billing admin',
      actionTitle: action.title,
      agent: 'Claude',
      agentVerified: true,
      door: 'agent',
      account: 'none',
      inputs: JSON.stringify(input),
      label: labelOf(action, input),
      confirmedAt: Date.now() - ago,
      status: 'done',
    });
  };
  await Promise.all(refunds.map(insert));
}

async function fill(ctx: MutationCtx, wiring?: Map<string, Wiring>) {
  await saveSettings(ctx, {
    companyName: 'Rackline',
    emailDomains: ['rackline.example'],
    setupDone: true,
    requestTimeBefore: demoTimeBefore,
    ...demoStatements,
  });

  const people = new Map<string, Id<'people'>>();
  for (const { key, name, team, isAdmin } of demoPeople) {
    const id = await ctx.db.insert('people', {
      name,
      team,
      isAdmin,
      subject: key,
      email: `${key}@rackline.example`,
      status: 'active',
      directoryUserId: `demo_${key}`,
    });
    people.set(key, id);
  }

  const groups = new Map<string, Id<'groups'>>();
  for (const group of demoGroups) {
    const id = await ctx.db.insert('groups', {
      name: group.name,
      source: group.manager ? 'local' : 'directory',
      status: 'active',
      externalId: group.manager ? undefined : `demo_${group.key}`,
      managerId: group.manager ? pick(people, group.manager) : undefined,
    });
    groups.set(group.key, id);
    const members = group.team
      ? demoPeople.filter((person) => person.team === group.team).map((person) => person.key)
      : group.members;
    for (const key of members) await ctx.db.insert('memberships', { groupId: id, personId: pick(people, key) });
  }

  const month = monthOf(Date.now());
  const tools = new Map<string, Id<'tools'>>();
  for (const { actions, grants, owner, usage, ...tool } of demoTools) {
    const ownerId = pick(people, owner);
    const toolId = await ctx.db.insert('tools', {
      ...tool,
      ...wiring?.get(tool.slug),
      kind: isPublicDemo() ? 'sample' : tool.kind,
      ownerId,
      status: 'active',
      logInputs: true,
    });
    tools.set(tool.slug, toolId);
    for (const [ago, counted] of [usage, ...demoEarlierUsage[tool.slug]].entries()) {
      await ctx.db.insert('usage', { toolId, month: monthBefore(month, ago), ...counted });
    }
    for (const { input, ...action } of actions) {
      await ctx.db.insert('actions', {
        ...action,
        toolId,
        enabled: true,
        remoteName: action.name,
        inputSchema: JSON.stringify({ type: 'object', additionalProperties: false, ...input }),
      });
    }
    for (const { to, level } of grants) {
      const group = groups.get(to);
      const subject =
        to === 'everyone'
          ? { type: 'everyone' as const }
          : group
            ? { type: 'group' as const, id: group }
            : { type: 'person' as const, id: pick(people, to) };
      await ctx.db.insert('grants', { toolId, subject, level, openedBy: ownerId });
    }
  }

  await fillCounts(ctx, { month, counts: demoCounts, personIds: [...people.values()] });
  for (const record of demoRecords) await ctx.db.insert('sampleRecords', record);

  const { tool: pilotTool, startedDaysAgo, endedDaysAgo, ...pilot } = demoPilot;
  await ctx.db.insert('pilots', {
    ...pilot,
    groupId: await ctx.db.insert('groups', { name: pilot.groupName, source: 'local', status: 'archived' }),
    tools: demoTools.filter(({ slug }) => slug === pilotTool).map(({ slug, name }) => ({ slug, name })),
    startedAt: Date.now() - startedDaysAgo * DAY,
    endedAt: Date.now() - endedDaysAgo * DAY,
    endedBy: pick(people, 'jonas'),
    closed: [],
  });

  for (const { person, supporters, text } of demoWishes) {
    await ctx.db.insert('wishes', {
      text,
      personId: pick(people, person),
      supporters: supporters.map((key) => pick(people, key)),
      status: 'waiting',
    });
  }

  const mira = pick(people, 'mira');
  const lena = pick(people, 'lena');
  const billing = pick(tools, 'billing');
  const refund = await ctx.db
    .query('actions')
    .withIndex('by_tool', (q) => q.eq('toolId', billing).eq('name', 'create_refund'))
    .unique();
  if (refund) await fillRefunds(ctx, refund, pick(people, 'greta'));
  await ctx.db.insert('requests', {
    personId: lena,
    toolId: billing,
    level: 'change',
    reason: 'Refund ride 88190, it was charged twice.',
    agent: 'Claude',
    attempt: refund ? { actionId: refund._id, ...demoAttempt } : undefined,
    status: 'waiting',
    escalated: false,
  });
  await ctx.db.insert('events', {
    kind: 'request.made',
    actorId: lena,
    personId: lena,
    toolId: billing,
    detail: 'Lena Okafor asked to look up and change things',
  });

  for (const { actor, tool, detail } of demoChanges) {
    const change = { kind: 'tool.changed' as const, actorId: pick(people, actor), toolId: pick(tools, tool), detail };
    await ctx.db.insert('events', change);
  }
  const claude = { personId: mira, agent: 'Claude', verified: true, lastUsedAt: Date.now() };
  await ctx.db.insert('agentsSeen', claude);

  const earlier = [
    { tool: 'rider', action: 'Look up a ride', door: 'agent', agent: 'Claude', inputs: '{"ride":"88213"}' },
    {
      tool: 'tickets',
      action: 'Create a ticket',
      door: 'agent',
      agent: 'Claude',
      inputs: '{"title":"Dock 14 offline"}',
    },
    { tool: 'rider', action: 'Opened in the browser', door: 'browser', agent: 'Browser' },
  ] as const;
  for (const { tool, action, ...call } of earlier) {
    await ctx.db.insert('calls', {
      ...call,
      personId: mira,
      toolId: pick(tools, tool),
      toolName: demoTools.find(({ slug }) => slug === tool)?.name ?? tool,
      actionTitle: action,
      agentVerified: true,
      account: 'none',
      status: 'done',
    });
  }
}

export const personas = query({
  args: {},
  handler: async (ctx) => {
    if (!env.DEMO_JWKS) return [];
    const people = await ctx.db.query('people').take(200);
    return demoPeople.flatMap(({ key, role }) => {
      const person = people.find((candidate) => candidate.subject === key);
      if (!person || !role) return [];
      return [{ key, name: person.name, team: person.team ?? '', role, paused: person.status === 'suspended' }];
    });
  },
});

export const seed = internalMutation({
  args: {},
  handler: async (ctx) => {
    requireDemo();
    if (await ctx.db.query('people').first()) return 'kept';
    await fill(ctx);
    return 'filled';
  },
});

export const wireOffice = internalMutation({
  args: { connectorKeyHash: v.string(), dockKeyHash: v.string() },
  handler: async (ctx, { connectorKeyHash, dockKeyHash }) => {
    requireDemo();
    for (const connector of await ctx.db.query('connectors').take(CLEAR_LIMIT)) {
      if (connector.name === DEMO_OFFICE) await ctx.db.delete('connectors', connector._id);
    }
    await ctx.db.insert('connectors', { name: DEMO_OFFICE, keyHash: connectorKeyHash, revoked: false, offers: [] });
    const dock = (await toolCalled(ctx, DEMO_DOCK)) ?? refuse(`The demo company has no "${DEMO_DOCK}".`);
    await ctx.db.patch('tools', dock._id, { keyHash: dockKeyHash });
  },
});

async function refill(ctx: MutationCtx) {
  const wiring = await currentWiring(ctx);
  await clear(ctx);
  await fill(ctx, wiring);
}

export const startOver = mutation({
  args: { confirm: v.literal(true) },
  handler: async (ctx) => {
    requireDemo();
    if (!(await ctx.auth.getUserIdentity())) refuse('Sign in first.');
    await spendPublicDemo(ctx, 'demoRestarts');
    await refill(ctx);
  },
});

async function lastTouched(ctx: MutationCtx) {
  const latest = await Promise.all(
    (['events', 'calls', 'requests', 'wishes', 'agentKeys'] as const).map(
      async (table) => (await ctx.db.query(table).order('desc').first())?._creationTime ?? 0,
    ),
  );
  return Math.max(...latest);
}

export const tidyUp = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!isPublicDemo()) return;
    const filledAt = (await ctx.db.query('settings').first())?._creationTime ?? 0;
    const touchedAt = await lastTouched(ctx);
    const isUntouched = touchedAt - filledAt < SAME_MOMENT_MS;
    const isQuiet = Date.now() - touchedAt > QUIET_MS;
    if (!isUntouched && (isQuiet || Date.now() - filledAt > OLD_MS)) await refill(ctx);
  },
});
