import rateLimiter from '@convex-dev/rate-limiter/test';
import { convexTest } from 'convex-test';
import { vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import schema from '@/convex/schema';

const modules = import.meta.glob('../../convex/**/*.*s');

export async function newCompany() {
  vi.stubEnv('DEMO_JWKS', '{"keys":[]}');
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  await t.mutation(internal.demo.seed, {});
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
  return { t, as, personId, toolId, groupId, levelOf, waitingRequest };
}
