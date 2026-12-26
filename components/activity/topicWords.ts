import type { Topic } from '@/convex/lib/topics';

export const topicWords = {
  opened: 'Access opened',
  closed: 'Access closed',
  asked: 'Asked for',
  answered: 'Requests answered',
  groups: 'Groups',
  tools: 'Tools',
  people: 'People and their AI apps',
  records: 'Records opened or asked for',
  settings: 'Settings',
} satisfies Record<Topic, string>;

const isTopic = (value: string): value is Topic => value in topicWords;

export const topics = Object.keys(topicWords).filter(isTopic);
