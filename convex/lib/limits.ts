import { HOUR, MINUTE, RateLimiter } from '@convex-dev/rate-limiter';
import { components } from '../_generated/api';

export const limits = new RateLimiter(components.rateLimiter, {
  agentRequests: { kind: 'token bucket', rate: 120, period: MINUTE, capacity: 240, maxReserved: 120, shards: 6 },
  slowedRecords: { kind: 'token bucket', rate: 1, period: 5 * MINUTE },
  loopMails: { kind: 'token bucket', rate: 1, period: 24 * HOUR },
  accessRequests: { kind: 'token bucket', rate: 20, period: HOUR },
});
