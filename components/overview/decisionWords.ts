import type { Infer } from 'convex/values';
import type { pilotDecision } from '@/convex/schema';

export type Decision = Infer<typeof pilotDecision>;

export const decisionWords = {
  goOn: 'Go on',
  change: 'Change something',
  stop: 'Stop',
} satisfies Record<Decision, string>;
