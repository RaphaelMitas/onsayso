import { chmodSync, existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { uptime } from 'node:os';
import type { Config } from './config.ts';
import { readConfig } from './config.ts';

function isAlive(pid: number) {
  try {
    return pid > 0 && process.kill(pid, 0);
  } catch {
    return false;
  }
}

export function openFile(path: string) {
  const lock = `${path}.lock`;
  return {
    path,
    exists: () => existsSync(path),
    read: (): Config => {
      const text = readFileSync(path, 'utf8');
      try {
        return readConfig(JSON.parse(text));
      } catch (error) {
        throw new Error(`${path}: ${error instanceof Error ? error.message : 'This is not JSON.'}`);
      }
    },
    write: (config: Config) => {
      const next = `${path}.next`;
      writeFileSync(next, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
      chmodSync(next, 0o600);
      renameSync(next, path);
    },
    remove: () => rmSync(path, { force: true }),
    hold: () => {
      const startedAt = Date.now() - uptime() * 1000;
      const holder = existsSync(lock) && statSync(lock).mtimeMs > startedAt ? Number(readFileSync(lock, 'utf8')) : 0;
      if (holder !== process.pid && isAlive(holder)) return false;
      try {
        writeFileSync(lock, String(process.pid));
      } catch {
        return true;
      }
      return true;
    },
    release: () => rmSync(lock, { force: true }),
  };
}
