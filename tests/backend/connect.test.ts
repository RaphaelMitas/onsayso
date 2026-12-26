import { expect, test } from 'vitest';
import { clients, clientsThatWork, guides, obstacleFor, placeOf } from '@/components/connect/clients';

const onThisComputer = 'http://127.0.0.1:3211/mcp';
const online = 'https://rackline.convex.site/mcp';

const working = (address: string, hasSignIn: boolean) =>
  clientsThatWork(placeOf({ address, hasSignIn })).map(({ label }) => label);

test('an AI app is only offered where it can work', () => {
  expect(working(onThisComputer, false)).toEqual(['Cursor', 'Claude Code']);
  expect(working(online, false)).toEqual(['Claude', 'Cursor', 'Claude Code']);
  expect(working(online, true)).toEqual(['Claude', 'ChatGPT', 'Cursor', 'Claude Code']);
});

test('every other app says in one sentence why not', () => {
  const place = placeOf({ address: onThisComputer, hasSignIn: true });
  expect(obstacleFor('claude', place)).toMatch(/can’t reach this address/);
  expect(obstacleFor('chatgpt', placeOf({ address: online, hasSignIn: false }))).toMatch(/An admin can do that/);
});

test('only Claude Code sends people to a terminal', () => {
  for (const { value } of clients) {
    const { steps } = guides[value]({ address: online, hasSignIn: false, isLocal: false, key: 'kl_1' });
    expect(JSON.stringify(steps).includes('terminal'), value).toBe(value === 'code');
  }
});

test('the button for Cursor carries the address and the key', () => {
  const { steps } = guides.cursor({ address: online, hasSignIn: false, isLocal: false, key: 'kl_1' });
  const link = new URL(steps[0].button?.href ?? '');
  expect(link.protocol).toBe('cursor:');
  expect(JSON.parse(atob(link.searchParams.get('config') ?? ''))).toEqual({
    url: online,
    headers: { Authorization: 'Bearer kl_1' },
  });
});
