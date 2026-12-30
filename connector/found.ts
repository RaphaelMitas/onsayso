import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { maskedInput, maskedText } from '../convex/lib/mask.ts';
import type { Run } from './config.ts';

export type Found = { key: string; run: Run; app: string };

const entrySchema = z.union([
  z.object({
    command: z.string().min(1),
    args: z.array(z.string()).default([]),
    env: z.record(z.string(), z.coerce.string()).default({}),
    cwd: z.string().optional(),
  }),
  z.object({
    url: z.url({ protocol: /^https?$/ }),
    headers: z.record(z.string(), z.coerce.string()).default({}),
  }),
]);
const fileSchema = z.object({
  mcpServers: z.record(z.string(), z.unknown()).optional(),
  servers: z.record(z.string(), z.unknown()).optional(),
});

function appFolder() {
  if (process.platform === 'win32') return process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming');
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support');
  return join(homedir(), '.config');
}

const places = () => [
  { app: 'Claude', path: join(appFolder(), 'Claude', 'claude_desktop_config.json') },
  { app: 'Claude Code', path: join(homedir(), '.claude.json') },
  { app: 'Cursor', path: join(homedir(), '.cursor', 'mcp.json') },
  { app: 'VS Code', path: join(appFolder(), 'Code', 'User', 'mcp.json') },
];

export function serversIn(raw: unknown, app: string): Found[] {
  const file = fileSchema.safeParse(raw);
  if (!file.success) return [];
  return Object.entries({ ...file.data.servers, ...file.data.mcpServers }).flatMap(([key, entry]) => {
    const parsed = entrySchema.safeParse(entry);
    return parsed.success ? [{ key, run: parsed.data, app }] : [];
  });
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

export function findServers(): Found[] {
  const all = places().flatMap(({ app, path }) => serversIn(readJson(path), app));
  return [...new Map(all.map((found) => [JSON.stringify(found.run), found])).values()];
}

export function shownRun(run: Run) {
  if ('url' in run) {
    const { origin, pathname } = new URL(run.url);
    return `${origin}${maskedText(pathname)}`;
  }
  const args = run.args.map((arg, index) => {
    const [shown] = Object.values(maskedInput({ [run.args[index - 1] ?? 'argument']: arg }));
    return String(shown);
  });
  return [run.command, ...args].join(' ').replaceAll(homedir(), '~');
}

export const secretsOf = (run: Run) => Object.keys('url' in run ? run.headers : run.env);
