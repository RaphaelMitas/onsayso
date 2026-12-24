import { ConvexError } from 'convex/values';
import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import type { ActionCtx } from './_generated/server';
import { env } from './_generated/server';
import type { Agent } from './lib/gateway';
import { mcpAddress } from './lib/links';
import { hashOf } from './lib/secrets';
import { admitUser } from './session';

type Caller = { personId: Id<'people'>; agent: Agent };

const unknownAgent: Agent = { name: 'Unknown agent', verified: false };
const agentHosts = [
  { domain: 'claude.ai', name: 'Claude' },
  { domain: 'chatgpt.com', name: 'ChatGPT' },
  { domain: 'openai.com', name: 'ChatGPT' },
  { domain: 'cursor.com', name: 'Cursor' },
];

const issuer = () => `https://${env.AUTHKIT_DOMAIN}`;

export function agentFrom(clientId: string): Agent {
  if (!URL.canParse(clientId)) return unknownAgent;
  const { protocol, hostname } = new URL(clientId);
  if (protocol !== 'https:') return unknownAgent;
  const known = agentHosts.find(({ domain }) => hostname === domain || hostname.endsWith(`.${domain}`));
  return { name: known?.name ?? hostname, verified: true };
}

export function resourceMetadata() {
  return Response.json({
    resource: mcpAddress(),
    bearer_methods_supported: ['header'],
    ...(env.AUTHKIT_DOMAIN ? { authorization_servers: [issuer()] } : {}),
  });
}

function notSignedIn(error?: 'invalid_token') {
  const about = `resource_metadata="${env.CONVEX_SITE_URL}/.well-known/oauth-protected-resource/mcp"`;
  return Response.json(
    { error: 'Sign in, or use a key from the page "Connect your agent".' },
    { status: 401, headers: { 'WWW-Authenticate': `Bearer ${error ? `error="${error}", ` : ''}${about}` } },
  );
}

async function fromKey(ctx: ActionCtx, key: string): Promise<Caller | null> {
  const found = await ctx.runMutation(internal.agentKeys.use, { hash: await hashOf(key) });
  return found && { personId: found.personId, agent: { name: found.name, verified: false } };
}

async function claimsOf(token: string) {
  const keys = createRemoteJWKSet(new URL(`${issuer()}/oauth2/jwks`));
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: issuer(),
      audience: mcpAddress(),
      requiredClaims: ['exp', 'sub'],
    });
    return payload;
  } catch (error) {
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}

async function fromSignIn(ctx: ActionCtx, token: string): Promise<Caller | null> {
  if (!env.AUTHKIT_DOMAIN) return null;
  const claims = await claimsOf(token);
  const clientId = typeof claims?.client_id === 'string' ? claims.client_id : '';
  if (!claims?.sub || claims.sub === clientId || claims.sub_profile === 'ai_agent') return null;
  return { personId: await admitUser(ctx, claims.sub), agent: agentFrom(clientId) };
}

export async function identify(ctx: ActionCtx, request: Request): Promise<Caller | Response> {
  const [, token] = /^Bearer +(\S+)$/i.exec(request.headers.get('Authorization') ?? '') ?? [];
  if (!token) return notSignedIn();
  try {
    const caller = token.startsWith('kl_') ? await fromKey(ctx, token) : await fromSignIn(ctx, token);
    return caller ?? notSignedIn('invalid_token');
  } catch (error) {
    if (error instanceof ConvexError) return Response.json({ error: String(error.data) }, { status: 403 });
    throw error;
  }
}
