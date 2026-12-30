import { chmodSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import type { Config } from './config.ts';
import { readConfig } from './config.ts';

export function openFile(path: string) {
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
  };
}
