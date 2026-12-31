import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from './demo';

function runIn(home: string, command: string) {
  const env = { ...process.env, HOME: home };
  const shell = spawn('/bin/sh', ['-c', `exec 0</dev/null 2>&1; ${command}`], { env, detached: true });
  let said = '';
  shell.stdout.on('data', (chunk) => (said += chunk));
  const stop = () => {
    if (shell.pid && shell.exitCode === null) process.kill(-shell.pid, 'SIGTERM');
  };
  return { said: () => said, stop };
}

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
  await jonas.getByRole('button', { name: 'Connect a computer' }).click();
  await jonas.getByRole('textbox', { name: 'Name for this computer' }).fill('Berlin office');
  await jonas.getByRole('button', { name: 'Get the command' }).click();
  await jonas.getByText('Mac or Linux', { exact: true }).click();
  const command = await jonas.getByLabel('Command to connect this computer').innerText();
  const connector = runIn(home, command);
  try {
    await expect.poll(connector.said, { timeout: 30_000 }).toContain('Offering Shelf');
    await expect(jonas.getByRole('dialog')).toHaveCount(0);
    await expect(jonas.getByRole('heading', { name: 'Tools from Berlin office' })).toBeVisible();
    await expect(jonas.getByRole('listitem').filter({ hasText: 'Shelf' })).toContainText('1 action');
    await jonas.getByRole('button', { name: 'Add Shelf' }).click();
    await jonas.getByRole('combobox', { name: 'Find a person' }).fill('Jonas');
    await jonas.getByRole('option').filter({ hasText: 'Jonas Weil' }).click();
    await expect(jonas.getByText('You decide who gets it, and you can use it right away.')).toBeVisible();
    await jonas.getByRole('dialog').getByRole('button', { name: 'Add Shelf' }).click();

    await expect(jonas.getByRole('heading', { name: 'Shelf', level: 1 })).toBeVisible();
    await expect(jonas.getByText('Look up only.')).toBeVisible();
    await expect(jonas.getByLabel('Shelf number')).toHaveValue('200');
    await jonas.getByRole('button', { name: 'See shelf' }).click();
    await expect(jonas.getByRole('status', { name: 'Answer' })).toHaveText('/shelf/200: 12 brake levers left');
    await jonas.goto('/activity');
    await expect(jonas.getByText(/looked at shelf in Shelf, in the browser/)).toBeVisible();
  } finally {
    connector.stop();
  }
  await jonas.goto('/');
  await expect(jonas.getByRole('listitem').filter({ hasText: 'Shelf' }).getByText('Offline')).toBeVisible();

  const again = runIn(home, command);
  try {
    await expect.poll(again.said, { timeout: 30_000 }).toMatch(/used before.*saved in this folder[^]*Offering Shelf/);
    await jonas.goto('/tools/shelf?tab=settings');
    await jonas.getByRole('button', { name: 'Remove', exact: true }).click();
    await jonas.getByRole('button', { name: 'Remove it' }).click();
    await expect(jonas.getByRole('region', { name: 'Notifications' })).toContainText('Shelf is removed');
    await expect(jonas.getByRole('link', { name: 'Shelf', exact: true })).toHaveCount(0);
  } finally {
    again.stop();
  }
});
