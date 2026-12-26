import type { Infer } from 'convex/values';
import { v } from 'convex/values';
import type { eventKind } from '../schema';

export const topic = v.union(
  v.literal('opened'),
  v.literal('closed'),
  v.literal('asked'),
  v.literal('answered'),
  v.literal('groups'),
  v.literal('tools'),
  v.literal('people'),
  v.literal('records'),
  v.literal('settings'),
);

export type Topic = Infer<typeof topic>;

export const topicOf = {
  'access.opened': 'opened',
  'pass.given': 'opened',
  'pass.used': 'opened',
  'access.closed': 'closed',
  'request.made': 'asked',
  'request.withdrawn': 'asked',
  'request.changed': 'asked',
  'request.approved': 'answered',
  'request.declined': 'answered',
  'group.created': 'groups',
  'group.changed': 'groups',
  'group.removed': 'groups',
  'group.joined': 'groups',
  'group.left': 'groups',
  'tool.added': 'tools',
  'tool.changed': 'tools',
  'connector.changed': 'tools',
  'person.changed': 'people',
  'agent.disconnected': 'people',
  'agent.looped': 'people',
  'key.created': 'people',
  'key.revoked': 'people',
  'standin.changed': 'people',
  'record.opened': 'records',
  'record.asked': 'records',
  'record.answered': 'records',
  'settings.changed': 'settings',
  'agents.paused': 'settings',
  'agents.resumed': 'settings',
  'wish.made': 'asked',
  'wish.answered': 'answered',
} satisfies Record<Infer<typeof eventKind>, Topic>;
