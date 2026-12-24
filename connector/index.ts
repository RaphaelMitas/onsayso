import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { ConvexClient } from 'convex/browser';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../convex/_generated/api.js';
import type { Outcome } from '../convex/lib/outcome.ts';
import { offersOf, readConfig } from './config.ts';
import { requestFor, send } from './send.ts';
import { work } from './work.ts';

const HEARTBEAT_MS = 20_000;

type JobId = FunctionReturnType<typeof api.jobs.waiting>[number];
type Job = NonNullable<FunctionReturnType<typeof api.jobs.claim>>;

function stop(problem: unknown): never {
  console.error(problem instanceof Error ? problem.message : problem);
  process.exit(1);
}

const { CONNECTOR_KEY: key, CONVEX_URL: url } = process.env;
if (!key || !url) stop('Set CONNECTOR_KEY and CONVEX_URL first.');

const { values } = parseArgs({ options: { config: { type: 'string', default: 'connector.json' } } });

function load() {
  try {
    const raw: unknown = JSON.parse(readFileSync(values.config, 'utf8'));
    return { config: readConfig(raw), offers: offersOf(raw) };
  } catch (error) {
    return stop(error);
  }
}

const { config, offers } = load();
const client = new ConvexClient(url);
const running = new Map<JobId, Promise<void>>();

async function perform(job: Job): Promise<Outcome> {
  const action = config.tools
    .find((tool) => tool.slug === job.tool)
    ?.actions.find((candidate) => candidate.name === job.action);
  if (!action) return { ok: false, problem: 'The connector does not offer this action.' };
  try {
    const request = requestFor(action, { input: JSON.parse(job.input), person: job.person, env: process.env });
    return await send(request, action.level);
  } catch (error) {
    return { ok: false, problem: error instanceof Error ? error.message : 'The request could not be built.' };
  }
}

async function take(connectorKey: string, jobId: JobId) {
  const done = await work({
    claim: () => client.mutation(api.jobs.claim, { key: connectorKey, jobId }),
    perform,
    report: (outcome) => client.mutation(api.jobs.report, { key: connectorKey, jobId, outcome }),
  });
  if (!done) return;
  const { job, outcome } = done;
  console.log(`${job.tool} ${job.action} for ${job.person}: ${outcome.ok ? 'done' : outcome.problem}`);
}

await client.mutation(api.connectors.announce, { key, offers }).catch(stop);
console.log(`Connected. Offering ${offers.map((offer) => offer.name).join(', ')}.`);

setInterval(() => client.mutation(api.connectors.heartbeat, { key }).catch(stop), HEARTBEAT_MS);

client.onUpdate(
  api.jobs.waiting,
  { key },
  (jobIds) => {
    for (const jobId of jobIds) {
      if (running.has(jobId)) continue;
      const taking = take(key, jobId)
        .catch((error: unknown) => console.error(error))
        .finally(() => running.delete(jobId));
      running.set(jobId, taking);
    }
  },
  stop,
);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await Promise.allSettled(running.values());
    process.exit(0);
  });
}
