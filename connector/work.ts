import { START_WITHIN_MS } from '../convex/lib/jobTimes.ts';
import type { Outcome } from '../convex/lib/outcome.ts';

const TOO_LATE = 'The office connector lost its connection for a moment, so nothing happened. Try again.';

export async function work<Job>(steps: {
  claim: () => Promise<Job | null>;
  perform: (job: Job) => Promise<Outcome>;
  report: (outcome: Outcome) => Promise<unknown>;
}) {
  const askedAt = Date.now();
  const job = await steps.claim();
  if (!job) return null;
  const isLate = Date.now() - askedAt > START_WITHIN_MS;
  const outcome: Outcome = isLate ? { ok: false, problem: TOO_LATE } : await steps.perform(job);
  await steps.report(outcome);
  return { job, outcome };
}

export function logLine({ tool, action }: { tool: string; action: string }, outcome: Outcome) {
  return `${tool} ${action}: ${outcome.ok ? 'done' : outcome.problem}`;
}
