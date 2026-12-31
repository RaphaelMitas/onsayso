import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { ConvexClient } from 'convex/browser';
import type { FunctionReturnType } from 'convex/server';
import { ConvexError } from 'convex/values';
import { api } from '../convex/_generated/api.js';
import { REPORT_WITHIN_MS } from '../convex/lib/jobTimes.ts';
import { hashOf, newSecret } from '../convex/lib/secrets.ts';
import { beatUntilRefused, wait } from './alive.ts';
import { openBackground } from './background.ts';
import { onlyHere, readConfig } from './config.ts';
import type { Config } from './config.ts';
import { openFile } from './file.ts';
import { finishEarlier, joinAs } from './join.ts';
import { openOffice } from './office.ts';
import { openSharing } from './share.ts';
import { bold, clean, dim, messageOf, openTerminal, plain } from './terminal.ts';
import { logLine, work } from './work.ts';

const SLOW_MS = 5000;
const GOODBYE_MS = 3000;

type JobId = FunctionReturnType<typeof api.jobs.waiting>[number];

const { values, positionals } = parseArgs({
  options: { config: { type: 'string', default: 'connector.json' } },
  allowPositionals: true,
});
const file = openFile(resolve(values.config));
const folder = dirname(file.path);
const background = openBackground(file.path);
const terminal = process.stdin.isTTY ? openTerminal() : null;
const say = terminal?.say ?? ((text = '') => console.log(clean(text)));
const running = new Map<JobId, Promise<void>>();
const hurry = Promise.withResolvers<void>();
let sayGoodbye: () => Promise<unknown> = async () => {};
let closeOffice = async () => {};
let letGo = () => {};
let isTakenOver = false;
let isLeaving = false;

async function leave(code: number): Promise<never> {
  if (isLeaving) return await new Promise<never>(() => {});
  isLeaving = true;
  if (running.size > 0) say('Finishing what is running. Press Ctrl+C again to leave now.');
  await Promise.race([Promise.allSettled(running.values()), wait(REPORT_WITHIN_MS), hurry.promise]);
  await Promise.race([closeOffice(), wait(GOODBYE_MS)]);
  letGo();
  const isBack = isTakenOver && (await background?.start());
  if (isTakenOver) say(isBack ? 'It keeps running in the background.' : 'It did not start in the background again.');
  if (!isBack) await Promise.race([sayGoodbye().catch(() => {}), wait(GOODBYE_MS)]);
  process.exit(code);
}

async function stop(problem: unknown): Promise<never> {
  console.error(clean(messageOf(problem)));
  return await leave(1);
}

for (const signal of ['SIGTERM', 'SIGHUP'] as const) process.on(signal, () => void leave(0));
process.on('SIGINT', () => {
  if (isLeaving) hurry.resolve();
  void leave(0);
});
process.on('uncaughtException', (error) => void stop(error));
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});

if (!globalThis.WebSocket) {
  await stop(`This needs Node.js 22 or newer, and this is ${process.version}. Get it for free at nodejs.org.`);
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
  const files = { file, waiting: openFile(`${file.path}.new`) };
  await finishEarlier(files, async (key) => await client.mutation(api.connectors.heartbeat, { key })).catch(stop);
  const before = await readFile();
  if (before?.url && before.url !== url && sharedIn(before)) {
    const question = `This folder already shares ${sharedIn(before)} with ${before.url}. Share it with ${url} instead?`;
    if (!(await terminal?.isYes(question, false))) await stop('Nothing was changed. Use an empty folder.');
  }
  const key = newSecret('klc');
  const next = { ...(before ?? readConfig({})), url, key };
  try {
    const keyHash = await hashOf(key);
    await joinAs(next, files, async () => await client.mutation(api.connectors.join, { key: code, keyHash }));
    return next;
  } catch (error) {
    if (!(before?.key && before.url === url && error instanceof ConvexError)) return await stop(error);
    say('This command was used before. Starting what is already saved in this folder.');
    return before;
  }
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
    `There is no ${values.config} in ${process.cwd()}.\nIf you ran this before, go to the folder you used then.\nIf not, open the app, choose "Add a tool", "Only in the office", "Connect a computer", and copy the command from there.`,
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
if (!file.hold()) {
  isTakenOver = false;
  await stop('It already runs from this folder in another window. Use that window, or close it first.');
}
letGo = file.release;

const client = new ConvexClient(url, { logger: false });
const slow = setTimeout(() => say(`Cannot reach ${url} yet. Still trying.`), SLOW_MS);
const config = saved ?? (await join(client, url, code));
const key = process.env.CONNECTOR_KEY ?? config.key ?? (await stop('Set CONNECTOR_KEY and CONVEX_URL first.'));

async function endFor(error: unknown) {
  say(`${messageOf(error)} It was removed in the app, or a new command took its place. Make a new command there.`);
  sayGoodbye = async () => {};
  isTakenOver = false;
  if (background?.isOn()) await background.remove();
  await leave(terminal ? 1 : 0);
}

const beat = async () => await client.mutation(api.connectors.heartbeat, { key });
sayGoodbye = async () => await client.mutation(api.connectors.goodbye, { key });
await beat().catch(async (error: unknown) => await (error instanceof ConvexError ? endFor(error) : stop(error)));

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
} else say(`Connected. Offering ${sharedIn(config) || 'nothing yet'}.`);

const reportProblem = (error: unknown) => say(messageOf(error));

async function take(jobId: JobId) {
  const done = await work({
    claim: () => client.mutation(api.jobs.claim, { key, jobId }),
    perform: office.perform,
    report: (outcome) => client.mutation(api.jobs.report, { key, jobId, outcome }),
  });
  if (done) say(logLine(done.job, done.outcome));
}

async function moveToBackground() {
  if (!terminal || isTakenOver) return false;
  if (!background) {
    say(
      'It stops when you close this window. To start it with this computer, press Windows and R, type shell:startup,',
    );
    say(`and save a file named onsayso.cmd there with this line: cd /d "${folder}" && node onsayso.mjs`);
    return false;
  }
  const missing = onlyHere(office.config());
  if (missing.length > 0) {
    say(`It stops when you close this window. To change that, first put ${missing.join(', ')} into ${file.path}.`);
    return false;
  }
  if (!(await terminal.isYes('Keep it running when this window closes, also after a restart?', true))) return false;
  file.release();
  if (!(await background.start())) {
    await background.remove();
    file.hold();
    say('This computer did not allow that, so it stops when you close this window.');
    return false;
  }
  say(`It runs in the background now. To share more or end it: cd "${folder}" && node onsayso.mjs`);
  if (background.note) say(background.note);
  return true;
}

async function offerToStay(last?: string) {
  say();
  const isMoved = await moveToBackground();
  if (last) say(last);
  if (!isMoved) return;
  sayGoodbye = async () => {};
  say('You can close this window.');
  await leave(0);
}

void office.tryAll().catch(reportProblem);
void beatUntilRefused({ beat, then: async () => await office.tryBroken().catch(reportProblem), say }).then(endFor);
client.onUpdate(
  api.jobs.waiting,
  { key },
  (jobIds) => {
    for (const jobId of jobIds) {
      if (isLeaving || running.has(jobId)) continue;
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
  say(dim(`What you share is saved in ${folder}, with its keys. Nothing is shared without your yes.`));
  if (sharedIn(config) && isJoining) await offerToStay();
  const isSlugFree = async (slug: string) => await client.query(api.connectors.isSlugFree, { key, slug });
  await openSharing({ terminal, office, mcpAddress, isSlugFree, offerToStay })();
  say('Still connected. Press Ctrl+C to stop.');
}
