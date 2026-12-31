import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';

export type Program = { words: string[]; folder: string; env: Record<string, string> };

const LOG = 'onsayso.log';
const GONE_WITHIN = 60;
const START_TRIES = 6;
const SETTLE_MS = 3000;
const exec = promisify(execFile);

const outputOf = async (command: string, ...args: string[]) =>
  await exec(command, args).then(
    ({ stdout }) => stdout,
    () => null,
  );

const escaped = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const xml = (text: string) => `<string>${escaped(text)}</string>`;

export function plistFor(label: string, { words, folder, env }: Program) {
  const log = xml(join(folder, LOG));
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key>${xml(label)}
<key>ProgramArguments</key><array>${words.map(xml).join('')}</array>
<key>WorkingDirectory</key>${xml(folder)}
<key>EnvironmentVariables</key><dict>${Object.entries(env)
    .map(([name, value]) => `<key>${escaped(name)}</key>${xml(value)}`)
    .join('')}</dict>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
<key>ThrottleInterval</key><integer>15</integer>
<key>Umask</key><integer>63</integer>
<key>StandardOutPath</key>${log}
<key>StandardErrorPath</key>${log}
</dict></plist>
`;
}

function onMac(label: string, program: Program) {
  const domain = `gui/${userInfo().uid}`;
  const job = `${domain}/${label}`;
  const path = join(homedir(), 'Library', 'LaunchAgents', `${label}.plist`);
  const state = async () => await outputOf('launchctl', 'print', job);
  const pause = async () => {
    await outputOf('launchctl', 'bootout', job);
    for (let tries = 0; tries < GONE_WITHIN && (await state()) !== null; tries += 1) await wait(500);
  };
  return {
    path,
    text: plistFor(label, program),
    log: join(program.folder, LOG),
    isRunning: async () => /\bpid = \d+/.test((await state()) ?? ''),
    begin: async () => {
      for (let tries = 0; tries < START_TRIES; tries += 1) {
        if ((await outputOf('launchctl', 'bootstrap', domain, path)) !== null) return;
        await wait(500);
      }
    },
    pause,
    remove: async () => {
      rmSync(path, { force: true });
      await pause();
    },
  };
}

function lastingNode() {
  const running = realpathSync(process.execPath);
  const known = (process.env.PATH ?? '').split(delimiter).map((folder) => join(folder, 'node'));
  return known.find((path) => existsSync(path) && realpathSync(path) === running) ?? process.execPath;
}

export function openBackground(config: string) {
  if (process.platform !== 'darwin') return null;
  const folder = dirname(config);
  const label = `onsayso.connector.${createHash('sha256').update(config).digest('hex').slice(0, 10)}`;
  const { PATH = '', NODE_EXTRA_CA_CERTS } = process.env;
  const env = { PATH, ...(NODE_EXTRA_CA_CERTS ? { NODE_EXTRA_CA_CERTS } : {}) };
  const program = { words: [lastingNode(), process.argv[1], '--config', config], folder, env };
  const way = onMac(label, program);
  return {
    ...way,
    isOn: () => existsSync(way.path),
    start: async () => {
      mkdirSync(dirname(way.path), { recursive: true });
      writeFileSync(way.path, way.text, { mode: 0o600 });
      await way.begin();
      await wait(SETTLE_MS);
      return await way.isRunning();
    },
  };
}
