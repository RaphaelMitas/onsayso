import { httpRouter } from 'convex/server';
import { env, httpAction } from './_generated/server';
import { handle } from './mcp';
import { resourceMetadata } from './mcpAuth';
import { check, redeem } from './toolApi';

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

for (const method of ['GET', 'POST', 'DELETE'] as const) http.route({ path: '/mcp', method, handler: handle });

for (const path of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp']) {
  http.route({ path, method: 'GET', handler: httpAction(async () => resourceMetadata()) });
}

http.route({ path: '/access/redeem', method: 'POST', handler: redeem });
http.route({ path: '/access/check', method: 'POST', handler: check });

export default http;
