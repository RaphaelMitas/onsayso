import { MINUTE, RateLimiter } from '@convex-dev/rate-limiter';
import { components } from '../_generated/api';

export const limits = new RateLimiter(components.rateLimiter, {
  agentRequests: { kind: 'token bucket', rate: 120, period: MINUTE, capacity: 240 },
});
