import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { exportJWK, generateKeyPair } from 'jose';

const ENV_FILE = '.env.local';
const readEnv = () => (existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : '');

function convex(...args) {
  const result = spawnSync('pnpm', ['exec', 'convex', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CONVEX_AGENT_MODE: 'anonymous' },
  });
  return { ok: result.status === 0, output: `${result.stdout}${result.stderr}` };
}

function must(result) {
  if (result.ok) return;
  console.error(result.output);
  process.exit(1);
}

const deployment = readEnv().match(/^CONVEX_DEPLOYMENT=(\S+)/m)?.[1];
if (deployment && !deployment.startsWith('anonymous:')) {
  console.error(`The demo only runs on a local backend, but ${ENV_FILE} points to ${deployment}.`);
  process.exit(1);
}

if (!deployment) must(convex('init'));

if (!readEnv().includes('DEMO_PRIVATE_JWK=')) {
  const { publicKey, privateKey } = await generateKeyPair('ES256', { extractable: true });
  const describe = async (key) => ({ ...(await exportJWK(key)), kid: 'demo', alg: 'ES256', use: 'sig' });
  must(convex('env', 'set', 'DEMO_JWKS', JSON.stringify({ keys: [await describe(publicKey)] })));
  must(convex('env', 'set', 'WORKOS_CLIENT_ID', 'demo'));
  must(convex('env', 'set', 'APP_URL', `http://localhost:${process.env.PORT ?? 3000}`));
  appendFileSync(ENV_FILE, `\nDEMO_PRIVATE_JWK='${JSON.stringify(await describe(privateKey))}'\n`);
}

must(convex('dev', '--once', '--run', 'demo:seed'));
console.log('The demo company is ready.');
