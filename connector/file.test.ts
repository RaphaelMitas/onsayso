import { mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { readConfig } from './config';
import { openFile } from './file';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'onsayso-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

test('one folder has one connector, and a lock from a crash or an earlier start of the computer does not count', () => {
  const file = openFile(join(folder, 'connector.json'));
  file.write(readConfig({}));
  const lock = `${file.path}.lock`;
  writeFileSync(lock, String(process.ppid));
  expect(file.hold()).toBe(false);
  utimesSync(lock, 0, 0);
  expect(file.hold()).toBe(true);
  writeFileSync(lock, '99999999');
  expect(file.hold()).toBe(true);
  expect(statSync(file.path).mode & 0o777).toBe(0o600);
});
