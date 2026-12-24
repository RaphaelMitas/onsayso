import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { loadEnvFile } from 'node:process';
import { ConvexHttpClient } from 'convex/browser';
import { importJWK, SignJWT } from 'jose';
import { api } from '../convex/_generated/api.js';

const CONNECTOR_NAME = 'Demo office';

loadEnvFile('.env.local');
const { NEXT_PUBLIC_CONVEX_URL: url, NEXT_PUBLIC_CONVEX_SITE_URL: siteUrl, DEMO_PRIVATE_JWK: jwk } = process.env;

async function signedInAs(person) {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: 'demo', typ: 'JWT' })
    .setSubject(person)
    .setIssuer(`${siteUrl}/demo`)
    .setAudience('demo')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(await importJWK(JSON.parse(jwk), 'ES256'));
  const client = new ConvexHttpClient(url);
  client.setAuth(token);
  return client;
}

async function newConnectorKey() {
  const admin = await signedInAs('jonas');
  for (const { id, name } of await admin.query(api.connectors.list)) {
    if (name === CONNECTOR_NAME) await admin.mutation(api.connectors.revoke, { connectorId: id });
  }
  return (await admin.action(api.connectors.create, { name: CONNECTOR_NAME })).key;
}

async function newDockKey() {
  const owner = await signedInAs('tomasz');
  const dock = await owner.query(api.tools.get, { slug: 'dock' });
  return (await owner.action(api.tickets.createToolKey, { toolId: dock.id })).key;
}

execFileSync('pnpm', ['exec', 'convex', 'env', 'set', 'APP_URL', `http://localhost:${process.env.PORT ?? 3000}`]);
const DOCK_API_KEY = randomBytes(32).toString('hex');
const [CONNECTOR_KEY, ACCESS_KEY] = await Promise.all([newConnectorKey(), newDockKey()]);

const programs = [
  ['pnpm', ['exec', 'next', 'dev'], {}],
  ['node', ['examples/dock-console/server.mjs'], { ACCESS_URL: siteUrl, ACCESS_KEY, DOCK_API_KEY }],
  [
    'node',
    ['connector/index.ts', '--config', 'examples/dock-console/connector.json'],
    { CONVEX_URL: url, CONNECTOR_KEY, DOCK_API_KEY },
  ],
].map(([command, args, env]) => spawn(command, args, { stdio: 'inherit', env: { ...process.env, ...env } }));

function stopAll(code) {
  for (const program of programs) program.kill('SIGTERM');
  process.exitCode = code;
}

for (const program of programs) program.once('exit', (code) => stopAll(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => stopAll(0));
