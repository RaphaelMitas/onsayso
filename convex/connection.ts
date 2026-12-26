import { env, query } from './_generated/server';
import { connectedApps } from './lib/connectedApps';
import { mcpAddress } from './lib/links';
import { requirePerson } from './lib/viewer';

export const get = query({
  args: {},
  handler: async (ctx) => {
    const person = await requirePerson(ctx);
    return {
      address: mcpAddress(),
      hasSignIn: env.AUTHKIT_DOMAIN !== undefined,
      apps: await connectedApps(ctx, person._id),
    };
  },
});
