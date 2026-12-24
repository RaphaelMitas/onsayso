import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import { action, mutation, query } from './_generated/server';
import { refuse } from './lib/refuse';

type ConnectorCard = {
  id: Id<'connectors'>;
  name: string;
  lastSeenAt: number | null;
  offers: (Doc<'connectors'>['offers'][number] & { added: boolean })[];
};

export const list = query({ args: {}, handler: async (): Promise<ConnectorCard[]> => [] });

export const create = action({
  args: { name: v.string() },
  handler: async (): Promise<{ connectorId: Id<'connectors'>; key: string; url: string }> => refuse('Not built yet.'),
});

export const revoke = mutation({
  args: { connectorId: v.id('connectors') },
  handler: async (): Promise<void> => refuse('Not built yet.'),
});

export const addTool = mutation({
  args: { connectorId: v.id('connectors'), offer: v.string(), ownerId: v.id('people') },
  handler: async (): Promise<{ slug: string }> => refuse('Not built yet.'),
});
