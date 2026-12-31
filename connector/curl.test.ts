import { describe, expect, test } from 'vitest';
import { offersOf, readConfig } from './config';
import { actionFrom, guessTitle, guessTool, readRequest, splitWords } from './curl';
import { requestFor } from './send';

const LINE = `curl -sS -X POST 'http://docks.local:4600/api/docks/14/restart?dry=no&api_key=abc123' \\
  -H 'X-Dock-Key: top secret' -H "Accept: */*" -H 'User-Agent: x' --data-raw '{"minutes":2,"note":"it'"'"'s stuck"}'`;

const about = {
  name: 'restart_dock',
  title: 'Restart dock',
  level: 'change',
  headersFromEnv: { 'X-Dock-Key': 'KEY' },
} as const;

describe('a pasted curl line', () => {
  test('is split like a shell does it', () => {
    expect(splitWords(`a 'b c' "d \\"e\\"" f\\ g $'h\\ni' ''`)).toEqual(['a', 'b c', 'd "e"', 'f g', 'h\ni', '']);
    expect(() => splitWords(`curl 'http://x`)).toThrow('quote is not closed');
  });

  test('becomes a method, an address, a body, and headers that stay here', () => {
    const request = readRequest(LINE);
    expect(request).toMatchObject({
      method: 'POST',
      origin: 'http://docks.local:4600',
      body: { minutes: 2, note: "it's stuck" },
      headers: [['X-Dock-Key', 'top secret']],
    });
    const likely = request.pieces.filter(({ isLikely }) => isLikely).map(({ name }) => name);
    expect(likely).toEqual(['dock_number', 'dry', 'minutes', 'note']);
    expect(JSON.stringify(request.pieces)).not.toContain('abc123');
  });

  test('turns the marked parts into fields and leaves the rest as it was', async () => {
    const request = readRequest(LINE);
    const marked = request.pieces
      .filter(({ name }) => ['dock_number', 'minutes'].includes(name))
      .map((piece) => ({ piece, words: piece.name }));
    expect(guessTitle(request, marked)).toBe('Restart dock');
    const action = actionFrom(request, { marked, ...about });
    const [tool] = readConfig({ tools: [{ slug: 'docks', name: 'Docks', description: '', actions: [action] }] }).tools;
    expect(tool.actions[0].url).toBe('http://docks.local:4600/api/docks/{dock_number}/restart?dry=no&api_key=abc123');
    const input = { dock_number: '7', minutes: 5 };
    const sent = requestFor(tool.actions[0], { input, person: 'mira', env: { KEY: 'top secret' } });
    expect(sent.url).toBe('http://docks.local:4600/api/docks/7/restart?dry=no&api_key=abc123');
    expect(await sent.json()).toEqual({ minutes: 5, note: "it's stuck" });
    expect(JSON.stringify(offersOf({ tools: [tool] }))).not.toMatch(/docks\.local|secret|abc123|stuck|"14"/);
  });

  test('understands a plain address, a placeholder and a sign-in', () => {
    const wiki = readRequest('http://wiki.local/search?q=holiday');
    expect(wiki.pieces.filter(({ isLikely }) => isLikely).map(({ name }) => name)).toEqual(['search_words']);
    expect(readRequest('curl https://a.local/rides/{ride}').pieces.at(-1)).toMatchObject({
      name: 'ride',
      isLikely: true,
    });
    expect(readRequest('curl -u me:pw a.local/x').headers).toEqual([['Authorization', `Basic ${btoa('me:pw')}`]]);
  });

  test.each([
    ['http://127.0.0.1:4781/stock/200', 'stock_number', 'See stock', 'stock'],
    ['http://docks.local/api/docks/14/history', 'dock_number', 'See dock history', 'docks'],
    ['curl -X POST http://localhost/api/v1/docks/14/restart', 'dock_number', 'Restart dock', 'docks'],
    ['http://wiki.local/search?q=holiday', 'search_words', 'Search', 'wiki'],
  ])('%s gets names that people understand', (line, field, title, tool) => {
    const request = readRequest(line);
    const marked = request.pieces.filter(({ isLikely }) => isLikely).map((piece) => ({ piece, words: piece.name }));
    expect(marked.map(({ words }) => words)).toEqual([field]);
    expect([guessTitle(request, marked), guessTool(request)]).toEqual([title, tool]);
    expect(guessTitle(request, [])).not.toMatch(/\d/);
  });

  test('sends its example only for a look-up, and never one that looks like a secret', () => {
    const offerFor = (line: string, level: 'look' | 'change') => {
      const request = readRequest(line);
      const marked = request.pieces.filter(({ isLikely }) => isLikely).map((piece) => ({ piece, words: piece.name }));
      const action = actionFrom(request, { marked, ...about, level });
      return JSON.stringify(offersOf({ tools: [{ slug: 'a', name: 'A', description: '', actions: [action] }] }));
    };
    expect(offerFor('http://a.local/stock/200', 'look')).toContain('"examples\\":[\\"200\\"]');
    expect(offerFor('http://a.local/stock/200', 'change')).not.toContain('200');
    const secret = `${'9f8a7b6c'.repeat(4)}`;
    expect(offerFor(`http://a.local/hooks/${secret}`, 'look')).not.toContain(secret);
  });

  test.each([
    [`curl http://a.local/ -H 'Cookie: session=1'`, 'your own sign-in'],
    [`curl http://a.local/ -b session=1`, 'your own sign-in'],
    [`curl http://a.local/ -F file=@x`, 'do not work here yet'],
    [`curl http://a.local/ -d a=b`, 'Only JSON'],
    ['curl -s', 'no web address'],
  ])('%s is refused in plain words', (line, words) => {
    expect(() => readRequest(line)).toThrow(words);
  });
});
