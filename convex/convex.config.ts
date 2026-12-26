import rateLimiter from '@convex-dev/rate-limiter/convex.config.js';
import { defineApp } from 'convex/server';
import { v } from 'convex/values';

const app = defineApp({
  env: {
    WORKOS_CLIENT_ID: v.string(),
    WORKOS_API_KEY: v.optional(v.string()),
    AUTHKIT_DOMAIN: v.optional(v.string()),
    ADMIN_EMAIL: v.optional(v.string()),
    APP_URL: v.optional(v.string()),
    COMPOSIO_API_KEY: v.optional(v.string()),
    RESEND_API_KEY: v.optional(v.string()),
    EMAIL_FROM: v.optional(v.string()),
    DEMO_JWKS: v.optional(v.string()),
    PUBLIC_DEMO: v.optional(v.string()),
  },
});

app.use(rateLimiter);

export default app;
