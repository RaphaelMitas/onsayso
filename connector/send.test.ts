import { afterEach, describe, expect, test, vi } from 'vitest';
import { offersOf, readConfig } from './config';
import { addressOf, fillBody, requestFor, send } from './send';

const restart = {
  name: 'restart',
  title: 'Restart',
  description: 'Restarts a dock.',
  level: 'change',
  input: { properties: { dock: { type: 'string' }, minutes: { type: 'number' } }, required: ['dock'] },
  method: 'POST',
  url: 'http://docks.local/api/{dock}/restart?note={dock}',
  body: { minutes: '{minutes}', note: 'Dock {dock}' },
  headersFromEnv: { 'X-Key': 'DOCK_KEY' },
};
const configWith = (action: object) => ({
  tools: [{ slug: 'dock', name: 'Dock', description: '', actions: [action] }],
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('connector requests', () => {
  test('inputs cannot leave their place in the address', () => {
    expect(addressOf(restart.url, { dock: '1/../2?x=1#y&z' })).toBe(
      'http://docks.local/api/1%2F..%2F2%3Fx%3D1%23y%26z/restart?note=1%2F..%2F2%3Fx%3D1%23y%26z',
    );
    for (const dock of ['', '.', '..', undefined])
      expect(() => addressOf(restart.url, { dock })).toThrow('not allowed');
  });

  test('the body keeps types and the request names the acting person', async () => {
    const [{ actions }] = readConfig(configWith(restart)).tools;
    const request = requestFor(actions[0], {
      input: { dock: '14', minutes: 2 },
      person: 'mira@rackline.example',
      env: { DOCK_KEY: 'secret' },
    });
    expect(await request.json()).toEqual({ minutes: 2, note: 'Dock 14' });
    expect(request.headers.get('X-Acting-Person')).toBe('mira@rackline.example');
    expect(request.headers.get('X-Key')).toBe('secret');
    expect(() => requestFor(actions[0], { input: { dock: '14' }, person: 'x', env: {} })).toThrow(
      'DOCK_KEY is missing',
    );
  });

  test.each([
    [302, 'unknown'],
    [408, 'unknown'],
    [500, 'unknown'],
    [503, 'unknown'],
    [404, undefined],
    [422, undefined],
  ])('a change answered with %i ends as %s', async (status, ended) => {
    vi.stubGlobal('fetch', async () => new Response('Oops', { status }));
    const request = new Request('http://docks.local/', { method: 'POST' });
    const outcome = await send(request, 'change');
    expect(outcome.ok ? 'ok' : outcome.ended).toBe(ended);
    expect(await send(request, 'look')).toEqual({ ok: false, problem: expect.any(String), detail: 'Oops' });
  });

  test('a certificate nobody trusts means that nothing was sent, also for a change', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed', { cause: { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' } });
    });
    const outcome = await send(new Request('https://docks.local/', { method: 'POST' }), 'change');
    expect(outcome).toMatchObject({ ok: false, problem: expect.stringContaining('nothing happened') });
    expect(outcome).not.toHaveProperty('ended');
  });

  test('filled bodies cannot add fields', () => {
    expect(fillBody({ note: '{dock}' }, { dock: '","admin":true' })).toEqual({ note: '","admin":true' });
  });

  test('a config with a field in the host or an unknown field is refused', () => {
    for (const url of [
      'http://{dock}.local/',
      'http://docks.local@{dock}/',
      'http://docks.local/{other}',
      '/relative',
    ]) {
      expect(() => readConfig(configWith({ ...restart, url }))).toThrow('config is not right');
    }
  });

  test('a key that cannot be sent is not repeated in the error', () => {
    const [{ actions }] = readConfig(configWith(restart)).tools;
    const send = () =>
      requestFor(actions[0], { input: { dock: '1' }, person: 'mira', env: { DOCK_KEY: 'top\nsecret' } });
    expect(send).toThrow('DOCK_KEY has signs that cannot be sent.');
  });

  test('what is announced holds no address and no header', () => {
    expect(JSON.stringify(offersOf(configWith(restart)))).not.toMatch(/docks\.local|DOCK_KEY/);
  });
});
