import { afterEach, expect, test, vi } from 'vitest';
import { serversIn } from './found';
import { actionsFrom, namesFor, openServer, outcomeFrom } from './servers';

afterEach(() => {
  vi.unstubAllGlobals();
});

const inputSchema = { type: 'object' } as const;

test('names fit the gateway, and stay the same after a restart in another order', () => {
  const first = namesFor(['getUser', 'get.user', `list_${'x'.repeat(60)}`], {});
  expect(first).toEqual({
    get_user: 'getUser',
    get_user2: 'get.user',
    [`list_${'x'.repeat(25)}`]: `list_${'x'.repeat(60)}`,
  });
  expect(namesFor(['get.user', 'getUser', 'new'], first)).toEqual({ ...first, new: 'new' });
});

test('an action changes something unless the server clearly says it only looks', () => {
  const levelWith = (annotations?: object) =>
    actionsFrom([{ name: 'a', inputSchema, annotations }], { a: 'a' }).map(({ level }) => level);
  expect(levelWith()).toEqual(['change']);
  expect(levelWith({ readOnlyHint: false })).toEqual(['change']);
  expect(levelWith({ readOnlyHint: true, destructiveHint: true })).toEqual(['change']);
  expect(levelWith({ readOnlyHint: true })).toEqual(['look']);
});

test('an error of the server is an error, and other parts are named', () => {
  expect(outcomeFrom({ content: [{ type: 'text', text: 'No' }], isError: true })).toMatchObject({
    ok: false,
    detail: 'No',
  });
  const picture = { type: 'image', data: '', mimeType: 'image/png' } as const;
  expect(outcomeFrom({ content: [{ type: 'text', text: 'Here' }, picture] })).toEqual({
    ok: true,
    text: 'Here\n[It also sent something that is not text: image]',
  });
});

test('one broken entry hides no other found server', () => {
  const found = serversIn(
    {
      mcpServers: {
        parts: {
          command: 'npx',
          args: ['parts', '--api-key', 'hunter2', '--token=hunter3'],
          env: { TOKEN: 'hunter4' },
        },
        wiki: { type: 'http', url: 'https://wiki.local/mcp?key=hunter5', headers: { Authorization: 'hunter6' } },
        broken: { nothing: true },
      },
    },
    'Claude',
  );
  expect(found.map(({ key }) => key)).toEqual(['parts', 'wiki']);
});

test('an action whose input cannot be read or is far too big is left out, and titles are plain text', () => {
  const nothing = { type: 'object', properties: { a: null } } as unknown as typeof inputSchema;
  const huge = { type: 'object', properties: { a: { description: 'x'.repeat(50_000) } } } as const;
  const tools = [
    { name: 'nothing', inputSchema: nothing },
    { name: 'huge', inputSchema: huge },
    { name: 'fine', title: 'Fine\u001b]52;c;aGk=\u0007', inputSchema },
  ];
  const actions = actionsFrom(tools, { nothing: 'nothing', huge: 'huge', fine: 'fine' });
  expect(actions).toMatchObject([{ name: 'fine', title: 'Fine ]52;c;aGk=' }]);
});

test('a server with an address that was restarted works again, without repeating the call that failed', async () => {
  let session = 'first';
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (_: string, { method, headers, body }: RequestInit) => {
    if (method !== 'POST') return new Response(null, { status: 405 });
    const { id, method: wanted, params } = JSON.parse(String(body));
    const isStart = wanted === 'initialize';
    if (!isStart && new Headers(headers).get('mcp-session-id') !== session) {
      return new Response('Session not found', { status: 404 });
    }
    if (id === undefined) return new Response(null, { status: 202 });
    if (wanted === 'tools/call') calls.push(params.name);
    const about = { capabilities: { tools: {} }, serverInfo: { name: 'wiki', version: '1' } };
    const result = isStart
      ? { protocolVersion: params.protocolVersion, ...about }
      : { content: [{ type: 'text', text: 'Found' }] };
    return Response.json({ jsonrpc: '2.0', id, result }, { headers: { 'mcp-session-id': session } });
  });
  const server = openServer({ url: 'http://wiki.local/mcp', headers: {} });
  expect(await server.call('order', {}, 'change')).toEqual({ ok: true, text: 'Found' });
  session = 'second';
  expect(await server.call('order', {}, 'change')).toMatchObject({ ok: false, ended: 'unknown' });
  expect(await server.call('order', {}, 'change')).toEqual({ ok: true, text: 'Found' });
  expect(calls).toEqual(['order', 'order']);
});
