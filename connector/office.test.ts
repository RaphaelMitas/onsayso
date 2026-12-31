import { afterEach, describe, expect, test, vi } from 'vitest';
import { readConfig } from './config';
import { openOffice } from './office';
import type { Server } from './servers';

const { openServer } = vi.hoisted(() => ({ openServer: vi.fn<() => Server>() }));
vi.mock('./servers', async (load) => ({ ...(await load<typeof import('./servers')>()), openServer }));

const PASTED_KEY = 'pasted-key';
const inputSchema = { type: 'object' } as const;
const tools = [
  { name: 'findPart', description: 'Finds.', inputSchema, annotations: { readOnlyHint: true } },
  { name: 'orderPart', inputSchema },
];
const entry = {
  slug: 'parts',
  name: 'Parts',
  description: '',
  run: { command: 'parts', env: { TOKEN: PASTED_KEY } },
};
const see = {
  name: 'see_dock',
  title: 'See dock',
  description: '',
  level: 'look',
  input: { properties: {} },
  method: 'GET',
  url: 'http://docks.local/',
  headersFromEnv: { 'X-Key': 'DOCKS_X_KEY' },
};
const docks = { slug: 'docks', name: 'Docks', description: '', actions: [see] };

function serverWith(list: Server['list']) {
  const call = vi.fn<Server['call']>(async () => ({ ok: true, text: 'Found' }));
  openServer.mockReturnValue({ watch: () => {}, list, call, close: async () => {} });
  return call;
}

function officeWith(raw: object) {
  const announce = vi.fn(async (offers: { slug: string }[]) => ({ name: 'Berlin', mcpAddress: '', added: [], offers }));
  const save = vi.fn();
  const office = openOffice({ config: readConfig(raw), announce, save, say: () => {} });
  const lastTold = () => announce.mock.lastCall?.[0] ?? [];
  return { office, save, announce, lastTold };
}

const jobFor = (tool: string, action: string) => ({ tool, action, input: '{"part":"bell"}', person: 'mira' });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('what a computer shares', () => {
  test('only listed actions run, under the name the server knows, and nothing secret is announced', async () => {
    const call = serverWith(async () => ({ about: undefined, tools, left: 0 }));
    const { office, announce } = officeWith({ servers: [entry] });
    await office.open();
    await office.tryAll();
    expect(await office.perform(jobFor('parts', 'find_part'))).toEqual({ ok: true, text: 'Found' });
    expect(call).toHaveBeenCalledWith('findPart', { part: 'bell' }, 'look');
    for (const action of ['findPart', 'wipe', 'constructor']) {
      expect(await office.perform(jobFor('parts', action))).toMatchObject({ ok: false });
    }
    expect(await office.perform(jobFor('elsewhere', 'find_part'))).toMatchObject({ ok: false });
    expect(call).toHaveBeenCalledOnce();
    expect(JSON.stringify(announce.mock.calls)).not.toContain(PASTED_KEY);
  });

  test('a server that does not start says so, and keeps its actions as they were', async () => {
    serverWith(async () => {
      throw new Error('No');
    });
    const actions = [{ name: 'find_part', title: 'Find', description: '', level: 'look', inputSchema: '{}' }];
    const { office, lastTold } = officeWith({ servers: [{ ...entry, names: { find_part: 'findPart' }, actions }] });
    await office.open();
    await office.tryAll();
    expect(lastTold()).toMatchObject([{ slug: 'parts', isAnswering: false, actions: [{ name: 'find_part' }] }]);
  });

  test('stopping wins over a start that is still going on', async () => {
    let answer = () => {};
    const started = new Promise<void>((resolve) => {
      answer = resolve;
    });
    serverWith(async () => {
      await started;
      return { about: undefined, tools, left: 0 };
    });
    const { office, lastTold, save } = officeWith({ servers: [entry] });
    await office.open();
    const trying = office.tryAll();
    await office.stopSharing('parts');
    answer();
    await trying;
    expect(lastTold()).toEqual([]);
    expect(save.mock.lastCall?.[0].servers).toEqual([]);
  });

  test('a web address is tried once with its key from the file, and the page hears if it answers', async () => {
    const fetched = vi.fn(async () => new Response('Wrong key', { status: 401 }));
    vi.stubGlobal('fetch', fetched);
    const { office, announce, lastTold } = officeWith({ tools: [docks], secrets: { DOCKS_X_KEY: PASTED_KEY } });
    await office.open();
    await office.tryAll();
    expect(lastTold()).toMatchObject([{ slug: 'docks', isAnswering: false }]);
    fetched.mockImplementation(async () => new Response('Fine'));
    await office.tryBroken();
    expect(lastTold()).toMatchObject([{ slug: 'docks', isAnswering: true }]);
    expect(JSON.stringify(announce.mock.calls)).not.toMatch(/pasted-key|docks\.local|X-Key/);
  });

  test('a server that grows too big keeps what it had, and the other tools stay', async () => {
    const list = vi.fn(async () => ({ about: undefined, tools, left: 0 }));
    serverWith(list);
    const { office, lastTold, save, announce } = officeWith({ servers: [entry], tools: [docks] });
    vi.stubGlobal('fetch', async () => new Response('Fine'));
    await office.open();
    await office.tryAll();
    const before = save.mock.lastCall?.[0];
    announce.mockRejectedValueOnce(new Error('Value is too large'));
    list.mockResolvedValue({ about: undefined, tools: [...tools, { name: 'grown', inputSchema }], left: 0 });
    await office.tryAll();
    expect(save.mock.lastCall?.[0]).toBe(before);
    expect(office.config().servers[0].actions.map(({ name }) => name)).toEqual(['find_part', 'order_part']);
    expect(lastTold().map(({ slug }) => slug)).toEqual(['docks', 'parts']);
  });

  test('more than a computer can share is refused before it is told or saved', async () => {
    const { office, announce, save } = officeWith({ tools: [docks] });
    await office.open();
    const description = 'x'.repeat(1_000_000);
    await expect(office.shareTool({ ...office.config().tools[0], description }, {})).rejects.toThrow('more than one');
    expect(announce).toHaveBeenCalledOnce();
    expect(save).not.toHaveBeenCalled();
  });

  test('an action shared while the tool is still being tried does not get lost', async () => {
    let answer = () => {};
    const slow = new Promise<void>((resolve) => {
      answer = resolve;
    });
    vi.stubGlobal('fetch', async () => {
      await slow;
      return new Response('Fine');
    });
    const { office, lastTold } = officeWith({ tools: [docks] });
    await office.open();
    const trying = office.tryAll();
    const [tool] = office.config().tools;
    await office.shareTool({ ...tool, actions: [...tool.actions, { ...tool.actions[0], name: 'two' }] }, {});
    answer();
    await trying;
    expect(lastTold()).toMatchObject([{ actions: [{ name: 'see_dock' }, { name: 'two' }] }]);
  });
});
