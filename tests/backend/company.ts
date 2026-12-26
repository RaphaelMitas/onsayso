import rateLimiter from '@convex-dev/rate-limiter/test';
import type { TestConvex } from 'convex-test';
import type { FunctionArgs } from 'convex/server';
import { convexTest } from 'convex-test';
import { vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import schema from '@/convex/schema';

type Decision = FunctionArgs<typeof api.requests.decide>['decision'];

const modules = import.meta.glob('../../convex/**/*.*s');

async function giveRequestToMira(t: TestConvex<typeof schema>) {
  await t.run(async (ctx) => {
    const mira = await ctx.db
      .query('people')
      .withIndex('by_subject', (q) => q.eq('subject', 'mira'))
      .unique();
    const request = await ctx.db.query('requests').first();
    if (!mira || !request) throw new Error('The demo company starts with Mira and one request');
    const reason = 'Refund ride 88213, the dock never locked.';
    await ctx.db.patch('requests', request._id, { personId: mira._id, reason, attempt: undefined });
  });
}

export async function newCompany(options: { transactionLimits?: boolean } = {}) {
  vi.stubEnv('DEMO_JWKS', '{"keys":[]}');
  const t = convexTest({ schema, modules, ...options });
  rateLimiter.register(t);
  await t.mutation(internal.demo.seed, {});
  await giveRequestToMira(t);
  const as = (key: string) => t.withIdentity({ subject: key });
  const personId = async (key: string) => {
    const me = await as(key).query(api.people.me, {});
    if (!me) throw new Error(`${key} is not in the demo company`);
    return me.id;
  };
  const toolId = async (slug: string) =>
    await t.run(async (ctx) => {
      const tool = await ctx.db
        .query('tools')
        .withIndex('by_slug', (q) => q.eq('slug', slug))
        .unique();
      if (!tool) throw new Error(`No tool ${slug}`);
      return tool._id;
    });
  const groupId = async (name: string) => {
    const group = (await as('jonas').query(api.groups.list, {})).find((candidate) => candidate.name === name);
    if (!group) throw new Error(`No group ${name}`);
    return group.id;
  };
  const levelOf = async (key: string, slug: string) => {
    const tools = await as(key).query(api.tools.home, {});
    return tools.find((tool) => tool.slug === slug)?.level ?? null;
  };
  const waitingRequest = async () => {
    const [request] = (await as('selin').query(api.requests.inbox, {})).yours;
    return request.id;
  };
  const decide = async (key: string, requestId: Id<'requests'>, decision: Decision) => {
    const request = await as(key).query(api.requests.get, { requestId });
    const seen = { level: request?.level ?? 'look', version: request?.version ?? 0 };
    await as(key).mutation(api.requests.decide, { requestId, seen, decision });
  };
  return { t, as, decide, personId, toolId, groupId, levelOf, waitingRequest };
}
