import { afterEach, describe, expect, test, vi } from 'vitest';
import { readConfig } from './config';
import { openOffice } from './office';
import type { Server } from './servers';
import { openSharing } from './share';
import type { Terminal } from './terminal';
import { clean, plain } from './terminal';

const { findServers, openServer } = vi.hoisted(() => ({ findServers: vi.fn(), openServer: vi.fn<() => Server>() }));
vi.mock('./found', () => ({ findServers }));
vi.mock('./servers', async (load) => ({ ...(await load<typeof import('./servers')>()), openServer }));

const PASSWORD = 'open sesame';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function talk(
  lines: string[],
  answers: (request: Request) => Response = () => new Response(''),
  { inBackground = 'off', shares = {} }: { inBackground?: 'on' | 'off' | 'never'; shares?: object } = {},
) {
  const asked: Request[] = [];
  vi.stubGlobal('fetch', async (request: Request) => {
    asked.push(request);
    return answers(request);
  });
  const said: string[] = [];
  const next = (question: string) => {
    said.push(plain(clean(question)));
    const line = lines.shift();
    if (line === undefined) throw new Error('Nothing was shared.');
    return line;
  };
  const terminal: Terminal = {
    say: (text = '') => said.push(plain(clean(text))),
    ask: async (question, usual = '') => next(question) || usual,
    askHidden: async (question) => next(question),
    isYes: async (question, usual) => (next(question) || (usual ? 'y' : 'n')) === 'y',
    choose: async (question, options, { usual = '' } = {}) => {
      options.forEach((option) => said.push(plain(clean(option))));
      return (next(question) || usual).split(' ').map((word) => Number(word) - 1);
    },
    isClosed: () => lines.length === 0,
  };
  const announce = vi.fn(async (offers: object[]) => ({ name: '', mcpAddress: '', added: [], offers }));
  const save = vi.fn();
  const office = openOffice({ config: readConfig(shares), announce, save, say: terminal.say });
  const offerToStay = async (last = '') => void said.push(`(stay?) ${plain(clean(last))}`);
  const turnOff = async () => void said.push('(off)');
  const way = { folder: '/home/onsayso', mcpAddress: '', inBackground, isSlugFree: async () => true };
  await openSharing({ terminal, office, ...way, offerToStay, turnOff })();
  return { said, asked, office, announce, saved: save.mock.lastCall?.[0] };
}

const PHONES = 'http://phones.local/find?name=reception';

describe('sharing an address', () => {
  test('asks which part changes, shares a look-up, and ends with what to do in the browser', async () => {
    const lines = ['1', PHONES, '1', '1', 'name', 'Phones', '', ''];
    const { said, asked, saved } = await talk(lines, () => new Response('Reception: 100'));
    expect(asked.map(({ method, url }) => [method, url])).toEqual([['GET', PHONES]]);
    expect(said).toContain('reception  http://phones.local/find?name=[reception]');
    expect(said).toContain('Nothing changes');
    expect(said).toContain('"reception" changes each time. What kind of thing is it, for example a name or a room?');
    expect(said.at(-1)).toBe('(stay?) Now press Add in your browser.');
    expect(saved.tools).toMatchObject([
      { slug: 'phones', actions: [{ url: 'http://phones.local/find?name={name}', method: 'GET', level: 'look' }] },
    ]);
    expect(saved.tools[0].actions[0].title).toBe('Look up Phones by name');
  });

  test('asks for a password when the tool wants one, and keeps it in the file only', async () => {
    const lines = ['1', PHONES, 'y', '1', 'mira', 'wrong', 'y', '1', 'mira', PASSWORD, '1', '3', 'Phones', 'All', 'y'];
    const right = `Basic ${btoa(`mira:${PASSWORD}`)}`;
    const { said, saved, announce } = await talk(lines, ({ headers }) =>
      headers.get('authorization') === right ? new Response('100') : new Response('No', { status: 401 }),
    );
    expect(said).toContain('It wants a password or key.');
    const told = said.findIndex((text) => text.includes('saved as readable text on this computer, in /home/onsayso'));
    expect(told).toBeGreaterThan(-1);
    expect(told).toBeLessThan(said.indexOf('User name:'));
    expect(said).toContain('It did not accept that password or key.');
    expect(saved.secrets).toEqual({ PHONES_LOCAL_AUTHORIZATION: right });
    expect(JSON.stringify([said, announce.mock.calls])).not.toMatch(/sesame|401|Basic|AUTHORIZATION/);
    expect(said).toContain(
      'Everyone who gets it uses this password or key, without seeing it. It stays on this computer.',
    );
  });

  test('a web page is pointed out and not shared by pressing Enter', async () => {
    const page = () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } });
    const { said, saved } = await talk(['1', PHONES, ''], page);
    expect(said).toContain('This is a web page made for people. AI apps get its code, not what you see.');
    expect([said.at(-1), saved]).toEqual(['Not shared.', undefined]);
  });

  test('a tool that does not answer can be tried again, and is never shared', async () => {
    const { said, asked, saved } = await talk(['1', PHONES, '1', '3'], () => new Response('Oops', { status: 500 }));
    expect(asked).toHaveLength(2);
    expect(said.at(-1)).toBe('Not shared.');
    expect(saved).toBeUndefined();
  });

  test('other text is never started or asked for', async () => {
    const { asked, saved } = await talk(['1', 'touch /tmp/x', '1', `curl ${PHONES} -d '{'`], () => new Response(''));
    expect([asked, saved]).toEqual([[], undefined]);
    expect(openServer).not.toHaveBeenCalled();
  });
});

describe('the way out', () => {
  const see = { name: 'see', title: 'See', description: '', level: 'look', input: { properties: {} } };
  const action = { ...see, method: 'GET', url: 'http://stock.local/' };
  const shares = { tools: [{ slug: 'stock', name: 'Stock', description: '', actions: [action] }] };
  const STAY = 'Keep it running when this window closes';

  test.each([
    ['off', '5', 'Stop sharing and end', 'Closing it stops the sharing.', true],
    ['never', '4', 'Stop sharing and end', 'On Linux and Windows this window has to stay open.', false],
    ['on', '4', 'Turn it off', 'It runs in the background, so you can close this window.', false],
  ] as const)('background %s: %s ends it, and one sentence says what closing does', async (...row) => {
    const [inBackground, number, label, sentence, canStay] = row;
    const { said } = await talk([number], undefined, { inBackground, shares });
    expect(said.join('\n')).toContain(sentence);
    expect([said.includes(label), said.includes(STAY)]).toEqual([true, canStay]);
    expect(said.at(-1)).toBe('(off)');
  });

  test('with nothing shared it can end as well', async () => {
    const { said } = await talk(['3']);
    expect(said).toContain('Nothing is shared from here.');
    expect(said.at(-1)).toBe('(off)');
  });
});

describe('sharing a program', () => {
  const list = async () => ({
    about: { name: 'parts', version: '1', description: '\u001b]52;c;aGk=\u0007 Finds parts.' },
    tools: [{ name: 'find', inputSchema: { type: 'object' as const } }],
    left: 0,
  });

  test('starts only after a yes that names it, and is shared only after a second one', async () => {
    findServers.mockReturnValue([
      { key: 'parts', app: 'Claude', run: { command: 'npx', args: ['--key', 'k'], env: {} } },
    ]);
    openServer.mockReturnValue({ watch: () => {}, list, call: vi.fn(), close: async () => {} });
    await talk(['2', '1', ''], () => new Response(''));
    expect(openServer).not.toHaveBeenCalled();
    const { said, saved } = await talk(['2', '1', 'y', 'y'], () => new Response(''));
    expect(said).toContain('Start parts now, to see what it can do?');
    expect(saved.servers).toMatchObject([{ slug: 'parts', actions: [{ name: 'find', level: 'change' }] }]);
    expect(said.join('')).not.toContain('--key');
  });
});

test('nothing from a tool can steer the terminal', () => {
  expect(clean('\u001b[1mbold\u001b[22m \u001b[2K\u001b]52;c;aGk=\u0007\nnext\u202e')).toBe(
    '\u001b[1mbold\u001b[22m  [2K ]52;c;aGk= \nnext ',
  );
});
