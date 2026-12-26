import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { api, internal } from '@/convex/_generated/api';
import { newCompanyWithAgents, siteUrl } from './agent';

const domain = 'rackline.authkit.example';
const claude = 'https://claude.ai/oauth/client.json';
const chatGpt = 'https://chatgpt.com/client.json';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function newSignIn() {
  vi.stubEnv('AUTHKIT_DOMAIN', domain);
  const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), kid: 'one', alg: 'RS256', use: 'sig' };
  vi.stubGlobal('fetch', async (url: string | URL) => {
    if (String(url) === `https://${domain}/oauth2/jwks`) return Response.json({ keys: [jwk] });
    throw new Error(`Unexpected request to ${url}`);
  });
  const token = async (
    change: { aud?: string; iss?: string; expires?: string; issued?: number; claims?: Record<string, string> } = {},
  ) =>
    await new SignJWT({ sub: 'mira', client_id: claude, ...change.claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'one' })
      .setIssuer(change.iss ?? `https://${domain}`)
      .setAudience(change.aud ?? `${siteUrl}/mcp`)
      .setExpirationTime(change.expires ?? '5m')
      .setIssuedAt(change.issued)
      .sign(privateKey);
  return { token, ...(await newCompanyWithAgents()) };
}

describe('agents that sign in through WorkOS', () => {
  test('a token for this address acts as its person, with the agent named after its app', async () => {
    const { token, agentWith, lastCalls } = await newSignIn();
    const { call } = await agentWith(await token());
    expect((await call('rider_find_ride', { ride: '88213' })).failed).toBe(false);
    expect((await lastCalls())[0]).toMatchObject({ agent: 'Claude', agentVerified: true });
  });

  test('an app that registered itself stays unknown', async () => {
    const { token, agentWith, lastCalls } = await newSignIn();
    const { call } = await agentWith(await token({ claims: { client_id: 'client_01ABC' } }));
    await call('rider_find_ride', { ride: '88213' });
    expect((await lastCalls())[0]).toMatchObject({ agent: 'Unknown AI app', agentVerified: false });
  });

  test('tokens for something else, from someone else, too old or without a person are refused', async () => {
    const { token, post } = await newSignIn();
    const wrong = [
      await token({ aud: 'client_01ABC' }),
      await token({ aud: 'https://other.example/mcp' }),
      await token({ iss: 'https://evil.example' }),
      await token({ expires: '-1m' }),
      await token({ claims: { sub: 'client_01ABC', client_id: 'client_01ABC' } }),
      await token({ claims: { sub_profile: 'ai_agent' } }),
      `${await token()}x`,
      'not-a-token',
    ];
    for (const each of wrong) {
      const answer = await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, each);
      expect(answer.status).toBe(401);
      expect(answer.headers.get('WWW-Authenticate')).toContain('invalid_token');
    }
  });

  test('a disconnected app stays out with old and with refreshed tokens, until it signs in anew', async () => {
    const { as, personId, token, post } = await newSignIn();
    const mira = await personId('mira');
    const inAnHour = Math.floor(Date.now() / 1000) + 3600;
    const issue = async (sid: string, issued?: number, client_id = claude) =>
      await token({ claims: { sid, client_id }, issued, expires: '2h' });
    const status = async (each: string) =>
      (await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, each)).status === 401 ? 'out' : 'in';
    expect(await status(await issue('grant_1'))).toBe('in');
    expect(await status(await issue('grant_2', undefined, chatGpt))).toBe('in');
    const connected = async () =>
      (await as('mira').query(api.agentKeys.connected, { personId: mira })).map(({ name }) => name).sort();
    expect(await connected()).toEqual(['ChatGPT', 'Claude']);
    const old = await issue('grant_1');
    await as('jonas').mutation(api.agentKeys.disconnect, { personId: mira, app: { type: 'signIn', agent: 'Claude' } });
    expect(await status(old)).toBe('out');
    expect(await status(await issue('grant_1', inAnHour))).toBe('out');
    expect(await status(await issue('grant_2', undefined, chatGpt))).toBe('in');
    expect(await connected()).toEqual(['ChatGPT']);
    expect(await status(await issue('grant_3', inAnHour))).toBe('in');
    const unused = await issue('never_seen');
    await as('mira').mutation(api.agentKeys.disconnect, { personId: mira, app: { type: 'all' } });
    expect(await status(unused)).toBe('out');
    expect(await status(await issue('grant_2', inAnHour, chatGpt))).toBe('out');
    expect(await connected()).toEqual([]);
  });

  test('the address tells agents where to sign in', async () => {
    const { t } = await newSignIn();
    for (const path of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp']) {
      expect(await (await t.fetch(path)).json()).toMatchObject({
        resource: `${siteUrl}/mcp`,
        authorization_servers: [`https://${domain}`],
      });
    }
  });
});

describe('"Go ahead" for all apps', () => {
  const DAY = 24 * 60 * 60_000;
  const jule = { rider: 'Jule Peters', email: 'jule@new.example' };
  const place = async ({ toolId }: Awaited<ReturnType<typeof newSignIn>>) => ({
    toolId: await toolId('rider'),
    action: 'edit_rider_email',
  });

  async function goingAhead() {
    const made = await newSignIn();
    const { as, token, agentWith } = made;
    const edit = async (claims: Record<string, string>, issued?: number) =>
      (await (await agentWith(await token({ claims, issued, expires: '400d' }))).call('rider_edit_rider_email', jule))
        .text;
    const goAhead = async () =>
      await as('mira').mutation(api.agentSettings.set, { ...(await place(made)), choice: 'run' });
    return { ...made, edit, goAhead };
  }

  test('an app that does not say who it is always asks', async () => {
    const { edit, goAhead } = await goingAhead();
    const unknown = { client_id: 'client_01ABC' };
    expect(await edit(unknown)).toContain('needs an OK');
    await goAhead();
    expect(await edit(unknown)).toContain('needs an OK');
    expect(await edit({ client_id: chatGpt })).toContain('needs an OK');
  });

  test('an app that was there keeps it with a new sign-in, and after the old one was cleaned up', async () => {
    const { t, edit, goAhead } = await goingAhead();
    expect(await edit({ client_id: chatGpt, sid: 'one' })).toContain('needs an OK');
    await goAhead();
    expect(await edit({ client_id: chatGpt, sid: 'one' })).toContain('is now jule@new.example');
    expect(await edit({ client_id: chatGpt, sid: 'two' })).toContain('is now jule@new.example');
    vi.useFakeTimers({ now: Date.now() + 80 * DAY, toFake: ['Date'] });
    expect(await edit({ client_id: chatGpt, sid: 'two' })).toContain('is now jule@new.example');
    vi.setSystemTime(Date.now() + 20 * DAY);
    await t.mutation(internal.cleanup.daily, {});
    const rows = await t.run(async (ctx) => (await ctx.db.query('agentsSeen').take(50)).filter(({ sid }) => sid));
    expect(rows.map(({ sid }) => sid)).toEqual(['two']);
    expect(await edit({ client_id: chatGpt, sid: 'two' })).toContain('is now jule@new.example');
    expect(await edit({ client_id: chatGpt, sid: 'three' })).toContain('is now jule@new.example');
  });

  test('a cleaned up row hands its age to rows from before the update', async () => {
    const { t, personId } = await goingAhead();
    const mira = await personId('mira');
    const row = { personId: mira, agent: 'Cursor', verified: true };
    await t.run(async (ctx) => {
      await ctx.db.insert('agentsSeen', { ...row, sid: 'old', since: 5, lastUsedAt: 1 });
      await ctx.db.insert('agentsSeen', { ...row, sid: 'new', lastUsedAt: Date.now() });
    });
    await t.mutation(internal.cleanup.daily, {});
    const left = await t.run(async (ctx) =>
      (await ctx.db.query('agentsSeen').take(50)).filter(({ agent }) => agent === 'Cursor'),
    );
    expect(left).toMatchObject([{ sid: 'new', since: 5 }]);
  });

  test('an app from before the update is as old as its first recorded call', async () => {
    const { t, edit, goAhead, personId } = await goingAhead();
    const mira = await personId('mira');
    await edit({ client_id: chatGpt, sid: 'one' });
    await goAhead();
    const forget = async () =>
      await t.run(async (ctx) => {
        for (const { _id, agent } of await ctx.db.query('agentsSeen').take(50))
          if (agent === 'ChatGPT') await ctx.db.delete('agentsSeen', _id);
      });
    await forget();
    expect(await edit({ client_id: chatGpt, sid: 'one' })).toContain('is now jule@new.example');
    await forget();
    await t.run(async (ctx) => {
      await ctx.db.insert('agentsSeen', {
        personId: mira,
        agent: 'ChatGPT',
        verified: true,
        sid: 'one',
        lastUsedAt: Date.now(),
      });
    });
    expect(await edit({ client_id: chatGpt, sid: 'one' })).toContain('is now jule@new.example');
  });

  test('an app that was disconnected starts anew, whatever it did before', async () => {
    const { as, edit, goAhead, personId } = await goingAhead();
    await edit({ client_id: chatGpt, sid: 'one' });
    await goAhead();
    expect(await edit({ client_id: chatGpt, sid: 'one' })).toContain('is now jule@new.example');
    const app = { type: 'signIn' as const, agent: 'ChatGPT' };
    await as('mira').mutation(api.agentKeys.disconnect, { personId: await personId('mira'), app });
    expect(await edit({ client_id: chatGpt, sid: 'two' }, Math.floor(Date.now() / 1000) + 3600)).toContain(
      'needs an OK',
    );
  });
});
