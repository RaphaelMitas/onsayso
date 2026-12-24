import { spawn } from 'node:child_process';
import { setTimeout as pause } from 'node:timers/promises';

const GRACE_MS = 5000;
const POLL_MS = 100;
const parent = process.ppid;

const stopWhenPipeCloses = '{ read -r line; kill 0; } <&3 &';
const programs = spawn(`${stopWhenPipeCloses} node scripts/demo-setup.mjs && node scripts/demo-run.mjs`, {
  shell: true,
  detached: true,
  stdio: ['ignore', 'inherit', 'inherit', 'pipe'],
});

function signalAll(signal) {
  try {
    return process.kill(-programs.pid, signal);
  } catch {
    return false;
  }
}

let isStopping = false;
async function stopAll(code) {
  if (isStopping) return;
  isStopping = true;
  signalAll('SIGTERM');
  for (let waited = 0; waited < GRACE_MS && signalAll(0); waited += POLL_MS) await pause(POLL_MS);
  signalAll('SIGKILL');
  process.exit(code);
}

programs.once('exit', (code) => stopAll(code ?? 1));
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stopAll(0));
setInterval(() => process.ppid === parent || stopAll(0), 1000);
