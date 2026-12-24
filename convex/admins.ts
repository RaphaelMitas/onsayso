import { query } from './_generated/server';
import { activeAdmins, requirePerson } from './lib/viewer';

export const names = query({
  args: {},
  handler: async (ctx) => {
    await requirePerson(ctx);
    return (await activeAdmins(ctx)).map((person) => person.name);
  },
});
