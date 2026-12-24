import { env, query } from './_generated/server';
import { mcpAddress } from './lib/links';
import { requirePerson } from './lib/viewer';

export const get = query({
  args: {},
  handler: async (ctx) => {
    await requirePerson(ctx);
    return { address: mcpAddress(), hasSignIn: env.AUTHKIT_DOMAIN !== undefined };
  },
});
