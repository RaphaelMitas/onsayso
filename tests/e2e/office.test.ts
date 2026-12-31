import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from './demo';

const base = test.extend<{ shelf: string; home: string }>({
  shelf: async ({}, provide) => {
    const server = createServer((request, response) => response.end(`${request.url}: 12 brake levers left`));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    await provide(`http://127.0.0.1:${port}`);
    server.close();
  },
  home: async ({}, provide) => {
    const home = mkdtempSync(join(tmpdir(), 'onsayso-'));
    await provide(home);
    rmSync(home, { recursive: true });
  },
});

base('one copied command brings an office tool in, and it can be tried right there', async ({ demo, shelf, home }) => {
  const folder = join(home, 'onsayso', 'berlin-office');
  mkdirSync(folder, { recursive: true });
  const see = {
    name: 'see_shelf',
    title: 'See shelf',
    description: 'See what is left.',
    level: 'look',
    input: { properties: { number: { type: 'string', description: 'Shelf number' } }, required: ['number'] },
    method: 'GET',
    url: `${shelf}/shelf/{number}`,
    example: { number: '200' },
  };
  const tools = [{ slug: 'shelf', name: 'Shelf', description: 'What is on the shelf.', actions: [see] }];
  writeFileSync(join(folder, 'connector.json'), JSON.stringify({ tools }));

  const jonas = await demo.as('Jonas Weil');
  await jonas.goto('/tools/new?office');
  await jonas.getByRole('button', { name: 'New connector' }).click();
  await jonas.getByRole('textbox', { name: 'Where does it run?' }).fill('Berlin office');
  await jonas.getByRole('button', { name: 'Get the command' }).click();
  const command = await jonas.getByLabel('Command to start the connector').textContent();
  const run = () =>
    spawn('/bin/sh', ['-c', `exec 0</dev/null; ${command}`], { env: { ...process.env, HOME: home }, detached: true });
  const connector = run();
  try {
    await expect(jonas.getByRole('heading', { name: 'Berlin office is connected' })).toBeVisible({ timeout: 30_000 });
    await expect(jonas.getByRole('dialog').getByText('It answers')).toBeVisible();
    await jonas.getByRole('dialog').getByRole('button', { name: 'Add Shelf' }).click();
    await jonas.getByRole('combobox', { name: 'Find a person' }).fill('Jonas');
    await jonas.getByRole('option').filter({ hasText: 'Jonas Weil' }).click();
    await expect(jonas.getByText('You decide who gets it, and you can use it right away.')).toBeVisible();
    await jonas.getByRole('dialog').getByRole('button', { name: 'Add Shelf' }).click();

    await expect(jonas.getByRole('heading', { name: 'Shelf', level: 1 })).toBeVisible();
    await expect(jonas.getByText('Look up and change')).toHaveCount(0);
    await expect(jonas.getByLabel('Shelf number')).toHaveValue('200');
    await jonas.getByRole('button', { name: 'See shelf' }).click();
    await expect(jonas.getByRole('status', { name: 'Answer' })).toHaveText('/shelf/200: 12 brake levers left');
    await jonas.goto('/activity');
    await expect(jonas.getByRole('listitem').filter({ hasText: 'See shelf' }).first()).toContainText('Shelf');
  } finally {
    if (connector.pid) process.kill(-connector.pid, 'SIGTERM');
  }

  const again = run();
  let said = '';
  again.stdout.on('data', (chunk) => (said += chunk));
  await expect.poll(() => said, { timeout: 20_000 }).toMatch(/used before.*saved in this folder[^]*Offering Shelf/);
  if (again.pid) process.kill(-again.pid, 'SIGTERM');
});
