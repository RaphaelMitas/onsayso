import { HOUR, MINUTE, RateLimiter } from '@convex-dev/rate-limiter';
import { components } from '../_generated/api';

export const limits = new RateLimiter(components.rateLimiter, {
  agentRequests: { kind: 'token bucket', rate: 120, period: MINUTE, capacity: 240, maxReserved: 120, shards: 6 },
  slowedRecords: { kind: 'token bucket', rate: 1, period: 5 * MINUTE },
  loopMails: { kind: 'token bucket', rate: 1, period: 24 * HOUR },
  demoWrites: { kind: 'token bucket', rate: 3000, period: HOUR, capacity: 1500, shards: 4 },
  demoRestarts: { kind: 'token bucket', rate: 20, period: HOUR, capacity: 5 },
  checkRings: { kind: 'token bucket', rate: 20, period: HOUR, capacity: 10 },
  accessRequests: { kind: 'token bucket', rate: 20, period: HOUR },
});
