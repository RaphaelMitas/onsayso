import { dirname, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { ConvexClient } from 'convex/browser';
import type { FunctionReturnType } from 'convex/server';
import { ConvexError } from 'convex/values';
import { api } from '../convex/_generated/api.js';
import { hashOf, newSecret } from '../convex/lib/secrets.ts';
import { openBackground } from './background.ts';
import { onlyHere, readConfig } from './config.ts';
import type { Config } from './config.ts';
import { openFile } from './file.ts';
import { openOffice } from './office.ts';
import { openSharing } from './share.ts';
import { bold, dim, messageOf, openTerminal, plain } from './terminal.ts';
import { logLine, work } from './work.ts';

const HEARTBEAT_MS = 30_000;
const SLOW_MS = 5000;
const LATE_MS = 15_000;

type JobId = FunctionReturnType<typeof api.jobs.waiting>[number];

const { values, positionals } = parseArgs({
  options: { config: { type: 'string', default: 'connector.json' } },
  allowPositionals: true,
});
const file = openFile(resolve(values.config));
const folder = dirname(file.path);
const background = openBackground(file.path);
const terminal = process.stdin.isTTY ? openTerminal() : null;
const say = terminal?.say ?? console.log;
const running = new Map<JobId, Promise<void>>();
let closeOffice = async () => {};
let isTakenOver = false;
let isLeaving = false;

async function leave(code: number): Promise<never> {
  if (isLeaving) return await new Promise<never>(() => {});
  isLeaving = true;
  await Promise.allSettled(running.values());
  await closeOffice();
  if (isTakenOver) {
    const isBack = await background?.start();
    say(isBack ? 'It keeps running in the background.' : 'It did not start in the background again.');
  }
  process.exit(code);
}

async function stop(problem: unknown): Promise<never> {
  console.error(messageOf(problem));
  return await leave(1);
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => void leave(0));
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});

if (!globalThis.WebSocket) {
  await stop(`This needs Node 22 or newer, and this is ${process.version}. Get it at nodejs.org.`);
}

const sharedIn = ({ tools, servers }: Config) => [...tools, ...servers].map(({ name }) => plain(name)).join(', ');

async function readFile() {
  try {
    return file.exists() ? file.read() : null;
  } catch (error) {
    return await stop(error);
  }
}

async function join(client: ConvexClient, url: string, code: string) {
  const before = await readFile();
  if (before?.url && before.url !== url && sharedIn(before)) {
    const question = `This folder already shares ${sharedIn(before)} with ${before.url}. Share it with ${url} instead?`;
    if (!(await terminal?.isYes(question, false))) await stop('Nothing was changed. Use an empty folder.');
  }
  const key = newSecret('klc');
  const config = { ...(before ?? readConfig({})), url, key };
  file.write(config);
  try {
    await client.mutation(api.connectors.join, { key: code, keyHash: await hashOf(key) });
  } catch (error) {
    if (before) file.write(before);
    else file.remove();
    if (!(before?.key && before.url === url && error instanceof ConvexError)) return await stop(error);
    say('This command was used before. Starting what is already saved in this folder.');
    return before;
  }
  return config;
}

const [command, address, code] = positionals;
const isJoining = command === 'join';
if (isJoining && !(address && code)) await stop('This command is not complete. Copy it from the app again.');

if (command === 'status' || command === 'stop') {
  if (command === 'stop') await background?.remove();
  const isRunning = (await background?.isRunning()) ?? false;
  say(`It ${isRunning ? 'runs' : 'does not run'} in the background.`);
  if (isRunning) {
    say(`What it did: ${background?.log}`);
    say(`To end that: node onsayso.mjs stop`);
  }
  process.exit(0);
}

const saved = isJoining ? null : await readFile();
if (!isJoining && !saved) {
  await stop(
    `There is no ${values.config} in ${process.cwd()}.\nIf you ran this before, go to the folder you used then.\nIf not, open the app, choose "Add a tool", "Only in the office", "New connector", and copy the command from there.`,
  );
}
const url =
  (isJoining ? address : (process.env.CONVEX_URL ?? saved?.url)) ??
  (await stop('Set CONNECTOR_KEY and CONVEX_URL first.'));

if (terminal && background?.isOn()) {
  isTakenOver = true;
  say('It runs in the background. While this window is open, it runs here instead.');
  await background.pause();
}

const client = new ConvexClient(url, { logger: false });
const slow = setTimeout(() => say(`Cannot reach ${url} yet. Still trying.`), SLOW_MS);
const config = saved ?? (await join(client, url, code));
const key = process.env.CONNECTOR_KEY ?? config.key ?? (await stop('Set CONNECTOR_KEY and CONVEX_URL first.'));

async function endFor(error: unknown) {
  say(
    `${messageOf(error)} The connector was removed in the app, or a new command took its place. Make a new command there.`,
  );
  isTakenOver = false;
  if (background?.isOn()) await background.remove();
  await leave(terminal ? 1 : 0);
}

async function beat() {
  try {
    await client.mutation(api.connectors.heartbeat, { key });
    return true;
  } catch (error) {
    if (error instanceof ConvexError) await endFor(error);
    throw error;
  }
}

await beat().catch(stop);

const office = openOffice({
  config,
  announce: (offers) => client.mutation(api.connectors.announce, { key, offers }),
  save: file.write,
  say,
});
closeOffice = office.close;
const { name, mcpAddress } = await office.open().catch(stop);
clearTimeout(slow);
if (terminal) {
  say();
  say(`${bold('Onsayso')}  Connected as ${bold(plain(name))}.`);
} else console.log(`Connected. Offering ${sharedIn(config) || 'nothing yet'}.`);

const reportProblem = (error: unknown) => say(messageOf(error));

async function stayConnected() {
  for (;;) {
    await wait(HEARTBEAT_MS);
    const beating = beat().catch(reportProblem);
    const isLate = await Promise.race([beating.then(() => false), wait(LATE_MS, true)]);
    if (isLate) say(`Lost the connection to ${url}. Trying until it is back.`);
    if ((await beating) && isLate) say('Connected again.');
    await office.tryBroken().catch(reportProblem);
  }
}

async function take(jobId: JobId) {
  const done = await work({
    claim: () => client.mutation(api.jobs.claim, { key, jobId }),
    perform: office.perform,
    report: (outcome) => client.mutation(api.jobs.report, { key, jobId, outcome }),
  });
  if (done) say(logLine(done.job, done.outcome));
}

async function offerToStay() {
  if (!terminal || isTakenOver) return;
  say();
  if (!background) {
    say(
      'It stops when you close this window. To start it with this computer, press Windows and R, type shell:startup,',
    );
    say(`and save a file named onsayso.cmd there with this line: cd /d "${folder}" && node onsayso.mjs`);
    return;
  }
  const missing = onlyHere(config);
  if (missing.length > 0) {
    say(`It stops when you close this window. To change that, first put ${missing.join(', ')} into ${file.path}.`);
    return;
  }
  if (!(await terminal.isYes('Keep it running when this window closes, also after a restart?', false))) {
    say('It stops when you close this window. To change that later, type: background');
    return;
  }
  if (!(await background.start())) {
    await background.remove();
    say('This computer did not allow that, so it stops when you close this window.');
    return;
  }
  say('Done. It runs in the background, and you can close this window.');
  if (background.note) say(background.note);
  say(`To share more, look at it or end it: cd "${folder}", then node onsayso.mjs, with status or stop after it.`);
  await leave(0);
}

void office.tryAll().catch(reportProblem);
void stayConnected();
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
  (error) => void (error instanceof ConvexError ? endFor(error) : reportProblem(error)),
);

if (terminal) {
  say(dim(`What you share is saved in ${folder}, with its keys.`));
  if (sharedIn(config) && !isTakenOver) {
    if (isJoining) await offerToStay();
    else say(dim('It stops when you close this window. To keep it running, type: background'));
  }
  const isSlugFree = async (slug: string) => await client.query(api.connectors.isSlugFree, { key, slug });
  await openSharing({ terminal, office, mcpAddress, isSlugFree, offerToStay })();
  say('Still connected. Press Ctrl+C to stop.');
}
