import { v } from 'convex/values';
import type { Infer } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { mutation, query } from './_generated/server';
import { refuse } from './lib/refuse';
import schema from './schema';

export type CheckStatus = Infer<typeof schema.tables.checks.validator>['status'];

type CheckCard = {
  id: Id<'checks'>;
  status: CheckStatus;
  tool: { id: Id<'tools'>; slug: string; name: string };
  title: string;
  confirmLabel: string;
  facts: { label: string; value: string }[];
  agent: string;
  problem: string | null;
  canRemember: boolean;
  createdAt: number;
  expiresAt: number;
};

export const waiting = query({ args: {}, handler: async (): Promise<CheckCard[]> => [] });

export const get = query({
  args: { checkId: v.string() },
  handler: async (): Promise<CheckCard | null> => null,
});

export const decide = mutation({
  args: { checkId: v.id('checks'), go: v.boolean(), remember: v.boolean() },
  handler: async (): Promise<void> => refuse('Not built yet.'),
});
