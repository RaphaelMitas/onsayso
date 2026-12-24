import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

const { ACCESS_URL, ACCESS_KEY, DOCK_API_KEY, DOCK_PORT = '4600' } = process.env;
if (!ACCESS_URL || !ACCESS_KEY || !DOCK_API_KEY) {
  console.error('Set ACCESS_URL, ACCESS_KEY and DOCK_API_KEY first.');
  process.exit(1);
}

const RESTART_MS = 60_000;
const COOKIE = 'dock_session';
const sessions = new Map();
const docks = new Map(
  Object.entries({
    3: { place: 'Main station', state: 'online', lock: 'locks correctly' },
    7: { place: 'River bridge', state: 'online', lock: 'locks correctly' },
    14: { place: 'Market square', state: 'offline', lock: 'did not lock at the last return' },
  }),
);

const words = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const safe = (text) => String(text).replace(/[&<>"']/g, (sign) => words[sign]);

async function askAccess(path, body) {
  const response = await fetch(new URL(path, ACCESS_URL), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${ACCESS_KEY}` },
    body: JSON.stringify(body),
  }).catch(() => null);
  return response?.ok ? await response.json() : null;
}

function restart(number, person) {
  const dock = docks.get(number);
  Object.assign(dock, { state: 'restarting', restartedBy: person });
  setTimeout(() => Object.assign(dock, { state: 'online', lock: 'locks correctly' }), RESTART_MS);
}

const describe = (number, { place, state, lock, restartedBy }) => ({ dock: number, place, state, lock, restartedBy });

function page(title, content) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${title}</title>
<style>
  :root { color-scheme: light dark }
  body { font: 16px/1.5 system-ui, sans-serif; max-width: 40rem; margin: 3rem auto; padding: 0 1rem }
  li { display: flex; gap: 1rem; align-items: center; padding: .75rem 0; border-top: 1px solid #8884 }
  ul { list-style: none; padding: 0 } li div { flex: 1 } small { opacity: .7; display: block }
  button { font: inherit; padding: .35rem .8rem; border-radius: .5rem; border: 1px solid #8886; cursor: pointer }
</style><h1>${title}</h1>${content}</html>`;
}

function consolePage({ name, level }) {
  const rows = [...docks].map(([number, dock]) => {
    const by = dock.restartedBy ? `, last restarted by ${safe(dock.restartedBy)}` : '';
    const button = `<form method="post" action="/docks/${number}/restart"><button>Restart</button></form>`;
    return `<li><div>Dock ${number}, ${safe(dock.place)}<small>${dock.state}, ${dock.lock}${by}</small></div>${level === 'change' ? button : ''}</li>`;
  });
  const note = level === 'change' ? 'You can look up and change things.' : 'You can look things up.';
  return page('Dock console', `<p>Hello ${safe(name)}. ${note}</p><ul>${rows.join('')}</ul>`);
}

const closed = page('Dock console', '<p>This tool is not open for you. Open it again from your list of tools.</p>');

function sessionOf(request) {
  const id = (request.headers.cookie ?? '').match(new RegExp(`${COOKIE}=(\\w+)`))?.[1];
  return id ? sessions.get(id) : undefined;
}

function hasApiKey(request) {
  const given = Buffer.from(String(request.headers['x-dock-key'] ?? ''));
  const wanted = Buffer.from(DOCK_API_KEY);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

function answerApi(request, path) {
  if (!hasApiKey(request)) return { status: 401, json: { error: 'Wrong key' } };
  const [, number, wantsRestart] = /^\/api\/docks\/(\w+)(\/restart)?$/.exec(path) ?? [];
  if (!docks.has(number)) return { status: 404, json: { error: 'There is no such dock' } };
  if (wantsRestart && request.method === 'POST') restart(number, request.headers['x-acting-person']);
  else if (wantsRestart || request.method !== 'GET') return { status: 405, json: { error: 'Not possible' } };
  return { status: 200, json: describe(number, docks.get(number)) };
}

async function answerPage(request, url) {
  const ticket = url.searchParams.get('ticket');
  if (ticket) {
    const visit = await askAccess('/access/redeem', { ticket });
    if (!visit) return { status: 403, html: closed };
    const id = randomBytes(32).toString('hex');
    sessions.set(id, visit.person);
    return { status: 303, location: '/', cookie: `${COOKIE}=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=3600` };
  }
  const person = sessionOf(request);
  const access = person && (await askAccess('/access/check', { email: person.email }));
  if (!access?.level) return { status: 403, html: closed };
  const [, number] = /^\/docks\/(\w+)\/restart$/.exec(url.pathname) ?? [];
  if (number && request.method === 'POST') {
    if (access.level !== 'change' || !docks.has(number)) return { status: 403, html: closed };
    restart(number, person.email);
    return { status: 303, location: '/' };
  }
  return { status: 200, html: consolePage({ name: person.name, level: access.level }) };
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const answer = url.pathname.startsWith('/api/') ? answerApi(request, url.pathname) : await answerPage(request, url);
  const { status, json, html, location, cookie } = answer;
  response.writeHead(status, {
    'Content-Type': json ? 'application/json' : 'text/html; charset=utf-8',
    'Referrer-Policy': 'no-referrer',
    ...(location ? { Location: location } : {}),
    ...(cookie ? { 'Set-Cookie': cookie } : {}),
  });
  response.end(json ? JSON.stringify(json) : (html ?? ''));
});

server.listen(Number(DOCK_PORT), 'localhost', () => console.log(`Dock console on http://localhost:${DOCK_PORT}`));
