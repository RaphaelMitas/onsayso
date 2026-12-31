import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { loadEnvFile } from 'node:process';
import { setTimeout as pause } from 'node:timers/promises';

loadEnvFile('.env.local');
const { NEXT_PUBLIC_CONVEX_URL: CONVEX_URL, NEXT_PUBLIC_CONVEX_SITE_URL: ACCESS_URL, PORT = '3000' } = process.env;

const bin = (name) => `node_modules/.bin/${name}`;
const agentMode = { CONVEX_AGENT_MODE: 'anonymous' };
const run = (name, ...args) =>
  execFileSync(bin(name), args, { stdio: 'inherit', env: { ...process.env, ...agentMode } });
const newKey = (prefix) => `${prefix}_${randomBytes(32).toString('hex')}`;
const hashOf = (key) => createHash('sha256').update(key).digest('hex');

const CONNECTOR_KEY = newKey('klc');
const ACCESS_KEY = newKey('klt');
const DOCK_API_KEY = newKey('dock');
const hashes = { connectorKeyHash: hashOf(CONNECTOR_KEY), dockKeyHash: hashOf(ACCESS_KEY) };

run('convex', 'env', 'set', 'APP_URL', `http://localhost:${PORT}`);
run('convex', 'run', 'demo:wireOffice', JSON.stringify(hashes));
execFileSync('node', ['connector/build.mjs'], { stdio: 'inherit' });
run('next', 'build');

function start(command, args, env) {
  return spawn(command, args, { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, ...env } });
}

function startNeeded(...how) {
  const program = start(...how);
  program.once('exit', (code) => process.exit(code ?? 1));
}

startNeeded(bin('convex'), ['dev'], agentMode);
while (!(await fetch(CONVEX_URL).catch(() => null))) await pause(100);
startNeeded(bin('next'), ['start', '--port', PORT], {});

const office = {
  'dock console': start('node', ['examples/dock-console/server.mjs'], { ACCESS_URL, ACCESS_KEY, DOCK_API_KEY }),
  'connector': start('node', ['connector/index.ts', '--config', 'examples/dock-console/connector.json'], {
    CONVEX_URL,
    CONNECTOR_KEY,
    DOCK_API_KEY,
  }),
};
for (const [name, program] of Object.entries(office)) {
  program.once('exit', () => console.error(`The ${name} stopped. The app keeps running without it.`));
}
