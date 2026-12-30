import { basename, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { ConvexClient } from 'convex/browser';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../convex/_generated/api.js';
import { hashOf, newSecret } from '../convex/lib/secrets.ts';
import { readConfig } from './config.ts';
import type { Config } from './config.ts';
import { openFile } from './file.ts';
import { openOffice } from './office.ts';
import { openSharing } from './share.ts';
import { bold, messageOf, openTerminal, plain } from './terminal.ts';
import { logLine, work } from './work.ts';

const HEARTBEAT_MS = 20_000;
const SLOW_MS = 5000;

type JobId = FunctionReturnType<typeof api.jobs.waiting>[number];

function stop(problem: unknown): never {
  console.error(messageOf(problem));
  process.exit(1);
}

if (!globalThis.WebSocket) stop(`This needs Node 22 or newer, and this is ${process.version}. Get it at nodejs.org.`);

const { values, positionals } = parseArgs({
  options: { config: { type: 'string', default: 'connector.json' } },
  allowPositionals: true,
});
const file = openFile(resolve(values.config));
const terminal = process.stdin.isTTY ? openTerminal() : null;
const say = terminal?.say ?? console.log;
const sharedIn = ({ tools, servers }: Config) => [...tools, ...servers].map(({ name }) => plain(name)).join(', ');

function readFile() {
  try {
    return file.exists() ? file.read() : null;
  } catch (error) {
    return stop(error);
  }
}

async function join(client: ConvexClient, url: string, code: string) {
  const before = readFile();
  if (before?.url && before.url !== url && sharedIn(before)) {
    const question = `This folder already shares ${sharedIn(before)} with ${before.url}. Share it with ${url} instead?`;
    if (!(await terminal?.isYes(question, false))) stop('Nothing was changed. Use an empty folder.');
  }
  const key = newSecret('klc');
  const config = { ...(before ?? readConfig({})), url, key };
  file.write(config);
  try {
    await client.mutation(api.connectors.join, { key: code, keyHash: await hashOf(key) });
  } catch (error) {
    if (before) file.write(before);
    else file.remove();
    stop(error);
  }
  return config;
}

const [command, address, code] = positionals;
const isJoining = command === 'join';
if (isJoining && !(address && code)) stop('This command is not complete. Copy it from the app again.');

const saved = isJoining ? null : readFile();
if (!isJoining && !saved) {
  stop(
    `There is no ${values.config} in ${process.cwd()}.\nIf you ran this before, go to the folder you used then.\nIf not, open the app, choose "Add a tool", "Only in the office", "New connector", and copy the command from there.`,
  );
}
const url = isJoining ? address : (process.env.CONVEX_URL ?? saved?.url);
if (!url) stop('Set CONNECTOR_KEY and CONVEX_URL first.');

const client = new ConvexClient(url, { logger: false });
const slow = setTimeout(() => say(`Cannot reach ${url} yet. Still trying.`), SLOW_MS);
const config = saved ?? (await join(client, url, code));
const key = process.env.CONNECTOR_KEY ?? config.key ?? stop('Set CONNECTOR_KEY and CONVEX_URL first.');

const office = openOffice({
  config,
  announce: (offers) => client.mutation(api.connectors.announce, { key, offers }),
  save: file.write,
  say,
});
const { name, mcpAddress } = await office.open().catch(stop);
clearTimeout(slow);
if (terminal) {
  say();
  say(`${bold('Onsayso')}  Connected as ${bold(plain(name))}.`);
} else console.log(`Connected. Offering ${sharedIn(config) || 'nothing yet'}.`);

const reportProblem = (error: unknown) => say(messageOf(error));
void office.tryAll().catch(reportProblem);
setInterval(() => {
  client.mutation(api.connectors.heartbeat, { key }).catch(stop);
  void office.tryBroken().catch(reportProblem);
}, HEARTBEAT_MS);

const running = new Map<JobId, Promise<void>>();

async function take(jobId: JobId) {
  const done = await work({
    claim: () => client.mutation(api.jobs.claim, { key, jobId }),
    perform: office.perform,
    report: (outcome) => client.mutation(api.jobs.report, { key, jobId, outcome }),
  });
  if (done) say(logLine(done.job, done.outcome));
}

client.onUpdate(
  api.jobs.waiting,
  { key },
  (jobIds) => {
    for (const jobId of jobIds) {
      if (running.has(jobId)) continue;
      running.set(
        jobId,
        take(jobId)
          .catch(reportProblem)
          .finally(() => running.delete(jobId)),
      );
    }
  },
  stop,
);

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.once(signal, async () => {
    await Promise.allSettled(running.values());
    await office.close();
    process.exit(0);
  });
}

if (terminal) {
  say(`What you share is saved here in ${basename(file.path)}, with its keys. Later, start it with: node onsayso.mjs`);
  const share = openSharing({
    terminal,
    office,
    mcpAddress,
    isSlugFree: (slug) => client.query(api.connectors.isSlugFree, { key, slug }),
  });
  await share();
  console.log('Still connected. Press Ctrl+C to stop.');
}
