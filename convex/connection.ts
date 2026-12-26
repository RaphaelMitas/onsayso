import { env, query } from './_generated/server';
import { mcpAddress } from './lib/links';
import { requirePerson } from './lib/viewer';

const MAX_APPS = 50;

export const get = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    const keys = await ctx.db
      .query('agentKeys')
      .withIndex('by_person', (q) => q.eq('personId', person._id).eq('revoked', false))
      .order('desc')
      .take(MAX_APPS);
    const seen = await ctx.db
      .query('agentsSeen')
      .withIndex('by_person', (q) => q.eq('personId', person._id))
      .take(MAX_APPS);
    const apps = [
      ...keys.map((key) => ({
        id: key._id,
        name: key.name,
        verified: false,
        keyId: key._id,
        madeAt: key._creationTime,
        lastUsedAt: key.lastUsedAt ?? null,
      })),
      ...seen
        .filter(({ keyId, stoppedAt }) => keyId === undefined && stoppedAt === undefined)
        .map((app) => ({
          id: app._id,
          name: app.agent,
          verified: app.verified,
          keyId: null,
          madeAt: app._creationTime,
          lastUsedAt: app.lastUsedAt,
        })),
    ];
    return { address: mcpAddress(), hasSignIn: env.AUTHKIT_DOMAIN !== undefined, apps };
  },
});
