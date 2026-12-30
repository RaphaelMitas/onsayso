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
    expect(await office.stopSharing('parts')).toBe('Parts');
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
});
