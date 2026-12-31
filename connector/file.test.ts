import { mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { readConfig } from './config';
import { openFile } from './file';
import { finishEarlier, joinAs } from './join';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'onsayso-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

const withKey = (key: string) => ({ ...readConfig({}), key });

function filesWith(key: string) {
  const path = join(folder, 'connector.json');
  const files = { file: openFile(path), waiting: openFile(`${path}.new`) };
  files.file.write(withKey(key));
  return files;
}

test('the key that works stays until the app has said yes to the new one', async () => {
  const files = filesWith('old');
  let accept = () => {};
  const joining = joinAs(withKey('new'), files, () => new Promise<void>((resolve) => (accept = resolve)));
  expect(files.file.read().key).toBe('old');
  accept();
  await joining;
  expect(files.file.read().key).toBe('new');
  expect(files.waiting.exists()).toBe(false);
});

test('a refused command leaves nothing behind, a lost network leaves the new key waiting', async () => {
  const files = filesWith('old');
  const refused = joinAs(withKey('new'), files, () => Promise.reject(new ConvexError('Used')));
  await expect(refused).rejects.toThrow('Used');
  expect([files.file.read().key, files.waiting.exists()]).toEqual(['old', false]);
  await expect(joinAs(withKey('new'), files, () => Promise.reject(new Error('Offline')))).rejects.toThrow('Offline');
  expect([files.file.read().key, files.waiting.read().key]).toEqual(['old', 'new']);
});

test('a waiting key is taken when the app knows it, and dropped only when the app refuses it', async () => {
  const files = filesWith('old');
  files.waiting.write(withKey('new'));
  await expect(finishEarlier(files, () => Promise.reject(new Error('Offline')))).rejects.toThrow('Offline');
  expect(files.waiting.exists()).toBe(true);
  await finishEarlier(files, () => Promise.reject(new ConvexError('Not valid')));
  expect([files.file.read().key, files.waiting.exists()]).toEqual(['old', false]);
  files.waiting.write(withKey('new'));
  await finishEarlier(files, async () => {});
  expect(files.file.read().key).toBe('new');
});

test('one folder has one connector, and a lock from a crash or an earlier start of the computer does not count', () => {
  const { file } = filesWith('old');
  const lock = `${file.path}.lock`;
  writeFileSync(lock, String(process.ppid));
  expect(file.hold()).toBe(false);
  utimesSync(lock, 0, 0);
  expect(file.hold()).toBe(true);
  writeFileSync(lock, '99999999');
  expect(file.hold()).toBe(true);
  expect(statSync(file.path).mode & 0o777).toBe(0o600);
});
