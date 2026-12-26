import { expect, test } from 'vitest';
import type { Client } from '@/components/connect/clients';
import { clients, clientWith, guides, obstacleFor, placeOf, previewOf } from '@/components/connect/clients';

const onThisComputer = 'http://127.0.0.1:3211/mcp';
const online = 'https://rackline.convex.site/mcp';

function obstacle(client: Client, address: string, hasSignIn: boolean, isDemo = false) {
  const chosen = clientWith(client);
  if (!chosen) throw new Error(`No ${client}`);
  return obstacleFor(chosen, placeOf({ address, hasSignIn }), isDemo);
}

test('an AI app that can’t connect says why in one sentence, and the others just connect', () => {
  expect(obstacle('chatgpt', onThisComputer, false, true)).toMatch(/^This is a demo, so ChatGPT can’t connect here/);
  expect(obstacle('claude', onThisComputer, true)).toMatch(/only exists on this computer/);
  expect(obstacle('chatgpt', online, false)).toMatch(/An admin can do that/);
  for (const client of ['cursor', 'code', 'other'] as const) expect(obstacle(client, onThisComputer, false)).toBeNull();
  for (const { value } of clients) expect(obstacle(value, online, true)).toBeNull();
});

test('a preview shows the real steps, but nothing of it can be used by mistake', () => {
  for (const client of ['claude', 'chatgpt'] as const) {
    const shown = JSON.stringify(previewOf(client).steps);
    expect(shown).toContain('your-company');
    expect(shown).not.toContain('href');
  }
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
