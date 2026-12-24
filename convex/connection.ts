import { env, query } from './_generated/server';
import { requirePerson } from './lib/viewer';

export const get = query({
  args: {},
  handler: async (ctx) => {
    await requirePerson(ctx);
    return { address: `${env.CONVEX_SITE_URL}/mcp`, hasSignIn: env.AUTHKIT_DOMAIN !== undefined };
  },
});
