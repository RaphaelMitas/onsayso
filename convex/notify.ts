import { v } from 'convex/values';
import { internalAction } from './_generated/server';

export const requestMade = internalAction({
  args: { requestId: v.id('requests') },
  handler: async (): Promise<void> => {},
});

export const requestDecided = internalAction({
  args: { requestId: v.id('requests') },
  handler: async (): Promise<void> => {},
});

export const groupGrew = internalAction({
  args: { groupId: v.id('groups'), actorId: v.id('people'), added: v.string(), ownerIds: v.array(v.id('people')) },
  handler: async (): Promise<void> => {},
});
