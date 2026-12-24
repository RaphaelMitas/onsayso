import { httpRouter } from 'convex/server';
import { env, httpAction } from './_generated/server';

const http = httpRouter();

http.route({
  path: '/demo/jwks',
  method: 'GET',
  handler: httpAction(async () =>
    env.DEMO_JWKS
      ? new Response(env.DEMO_JWKS, { headers: { 'Content-Type': 'application/json' } })
      : new Response('Not found', { status: 404 }),
  ),
});

export default http;
