import { v } from 'convex/values';
import { action } from './_generated/server';
import type { Level } from './lib/access';
import { refuse } from './lib/refuse';
import { actionCheck, level } from './schema';

type App = { slug: string; name: string; description: string; logo: string | null };
type AppAction = { remoteName: string; title: string; description: string; level: Level };

export const searchApps = action({
  args: { text: v.string() },
  handler: async (): Promise<App[]> => refuse('Not built yet.'),
});

export const appActions = action({
  args: { app: v.string() },
  handler: async (): Promise<AppAction[]> => refuse('Not built yet.'),
});

export const addTool = action({
  args: {
    app: v.string(),
    name: v.string(),
    description: v.string(),
    account: v.union(v.literal('personal'), v.literal('shared')),
    actions: v.array(v.object({ remoteName: v.string(), level, check: actionCheck })),
  },
  handler: async (): Promise<{ slug: string }> => refuse('Not built yet.'),
});

export const connectAccount = action({
  args: { toolId: v.id('tools') },
  handler: async (): Promise<{ url: string }> => refuse('Not built yet.'),
});

export const confirmAccount = action({
  args: { toolId: v.id('tools') },
  handler: async (): Promise<{ connected: boolean }> => refuse('Not built yet.'),
});

export const disconnectAccount = action({
  args: { toolId: v.id('tools') },
  handler: async (): Promise<void> => refuse('Not built yet.'),
});
