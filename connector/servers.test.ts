import { expect, test } from 'vitest';
import { serversIn, shownRun } from './found';
import { actionsFrom, namesFor, outcomeFrom } from './servers';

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

test('found servers are shown without their secrets, and one broken entry hides no other', () => {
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
  expect(found.map(({ run }) => shownRun(run)).join('\n')).not.toContain('hunter');
});
