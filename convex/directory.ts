import { action } from './_generated/server';
import { refuse } from './lib/refuse';

export const syncNow = action({
  args: {},
  handler: async (): Promise<{ people: number; groups: number }> => refuse('Not built yet.'),
});
