import { summaryOf } from '../convex/lib/actionAdvice.ts';
import { humanise, plural } from '../convex/lib/describe.ts';
import { firstFree, numbered } from '../convex/lib/numbered.ts';
import { clip } from '../convex/lib/outcome.ts';
import type { Run, ToolConfig } from './config.ts';
import type { Marked, Pasted } from './curl.ts';
import { actionFrom, guessTitle, readRequest, splitWords } from './curl.ts';
import type { Found } from './found.ts';
import { findServers, secretsOf, serversIn, shownRun } from './found.ts';
import type { Office } from './office.ts';
import { tryAction } from './office.ts';
import { MAX_NAME, openServer, plainName, titleOf } from './servers.ts';
import type { Terminal } from './terminal.ts';
import { bold, dim, messageOf, plain } from './terminal.ts';

const MAX_SLUG = 30;
const SHOWN_ANSWER = 160;
const SHOWN_DEEDS = 3;

type Setup = {
  terminal: Terminal;
  office: Office;
  mcpAddress: string;
  isSlugFree: (slug: string) => Promise<boolean>;
};

const slugBase = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_SLUG)
    .replace(/^-+|-+$/g, '') || 'tool';

export function readRun(line: string): Run {
  const words = splitWords(line);
  const start = words.findIndex((word) => !/^[A-Za-z_]\w*=/.test(word));
  const [command, ...args] = words.slice(start);
  if (start < 0 || !command) throw new Error('There is no command in this line.');
  const env = Object.fromEntries(
    words.slice(0, start).map((word) => [word.slice(0, word.indexOf('=')), word.slice(word.indexOf('=') + 1)]),
  );
  return { command, args, env };
}

const isMcpAddress = (line: string) => /^https?:\/\/\S+$/.test(line) && /\/(mcp|sse)\/?$/.test(line.split('?')[0]);
const isRequest = (line: string) => /^curl(\.exe)?\s/i.test(line) || /^https?:\/\/\S+$/i.test(line);

export function openSharing({ terminal, office, mcpAddress, isSlugFree }: Setup) {
  const { say, ask, isYes, read } = terminal;
  let shown: Found[] = [];

  const shared = () => [...office.config().servers, ...office.config().tools];

  async function freeSlug(name: string) {
    const used = new Set(shared().map(({ slug }) => slug));
    for (const slug of numbered(slugBase(name), MAX_SLUG)) {
      if (!used.has(slug) && (await isSlugFree(slug))) return slug;
    }
    throw new Error('There is no free name for this tool.');
  }

  function showStart() {
    const known = new Set(office.config().servers.map(({ run }) => JSON.stringify(run)));
    shown = findServers().filter(({ run }) => !known.has(JSON.stringify(run)) && !isOnsayso(run));
    say();
    if (shared().length > 0) {
      const names = shared().map(({ name }) => plain(name));
      say(`${bold('Shared')}  ${names.join(', ')}  ${dim(`To end one, type: stop ${names[0]}`)}`);
      say();
    }
    if (shown.length > 0) {
      say(`${bold('Found on this computer')}  ${dim('Whoever gets one works with the sign-in it has here.')}`);
      const width = Math.max(...shown.map(({ key }) => plain(key).length));
      const appWidth = Math.max(...shown.map(({ app }) => app.length));
      shown.forEach(({ key, run, app }, index) => {
        const start = `${String(index + 1).padStart(3)}  ${plain(key).padEnd(width)}  ${app.padEnd(appWidth)}  `;
        const room = Math.max((process.stdout.columns || 100) - start.length - 3, 20);
        const how = plain(shownRun(run));
        say(`${start}${dim(how.length > room ? `${how.slice(0, room - 1)}…` : how)}`);
      });
      say();
    }
    say(bold(shared().length > 0 ? 'Share something else?' : 'What may your company use?'));
    say(
      `${shown.length > 0 ? 'Type a number, or paste' : 'Paste'} a curl line, a web address, or the command of an MCP server.`,
    );
    if (shared().length === 0) say(dim('For example: curl http://wiki.local/search?q=holiday'));
  }

  const isOnsayso = (run: Run) =>
    ('url' in run ? [run.url] : run.args).some((text) => text.replace(/\/$/, '') === mcpAddress);

  async function shareServer({ key, run }: Pick<Found, 'key' | 'run'>, asksName: boolean) {
    if (isOnsayso(run)) throw new Error('This is Onsayso itself. Sharing it would send AI apps in a circle.');
    say(dim('Starting it. The first time can take a minute.'));
    const server = openServer(run);
    try {
      const { about, tools, left } = await server.list();
      if (tools.length === 0) throw new Error('It started, but it offers no actions.');
      const known = humanise(key);
      const name = plain(asksName ? await ask('What should people call it?', about?.title ?? known) : known);
      const slug = await freeSlug(name);
      const description = summaryOf(plain(about?.description ?? '')) || deedsIn(tools.map(titleOf));
      const entry = { slug, name, description, run, names: {}, actions: [] };
      const actions = await office.shareServer(entry, server);
      const looks = actions.filter(({ level }) => level === 'look').length;
      const onlyLooks = `${looks} only ${looks === 1 ? 'looks' : 'look'} things up`;
      say(`${bold(name)} is offered: ${plural(actions.length, 'action', 'actions')}, ${onlyLooks}.`);
      const secrets = secretsOf(run);
      if (secrets.length > 0)
        say(dim(`${plain(secrets.join(', '))} stays here. Everyone who gets the tool works with it.`));
      if (left > 0) say(`It has ${left} more. Only the first ${tools.length} are offered.`);
      sayNext();
    } catch (error) {
      await server.close();
      throw error;
    }
  }

  const sayNext = () => say(`Now press ${bold('Add')} in your browser. Keep this window open.`);

  async function askMarked({ pieces }: Pasted): Promise<Marked[]> {
    if (pieces.length === 0) return [];
    say('Which part changes each time? The AI app will fill it in.');
    pieces.forEach(({ value, place, key }, index) => {
      say(
        `${String(index + 1).padStart(3)}  ${plain(String(value))}${place === 'path' ? '' : dim(`  (${plain(key)})`)}`,
      );
    });
    const likely = pieces.flatMap(({ isLikely }, index) => (isLikely ? [index + 1] : [])).join(' ');
    const answer = await ask('Numbers, or "none":', likely || 'none');
    const picked = [...new Set(answer.match(/\d+/g) ?? [])].map(Number).filter((number) => pieces[number - 1]);
    const marked: Marked[] = [];
    for (const number of picked) {
      const piece = pieces[number - 1];
      const words = plain(await ask(`What is ${bold(plain(String(piece.value)))}?`, piece.name.replaceAll('_', ' ')));
      marked.push({ piece, words });
    }
    return marked;
  }

  function placeSecrets(slug: string, headers: Pasted['headers']) {
    const secrets = { ...office.config().secrets };
    const headersFromEnv: Record<string, string> = {};
    for (const [header, value] of headers) {
      const base = `${slug}_${header}`.toUpperCase().replace(/\W+/g, '_');
      const variable = firstFree(base, base.length + 3, (name) => (secrets[name] ?? value) !== value);
      secrets[variable] = value;
      headersFromEnv[header] = variable;
    }
    return { secrets, headersFromEnv };
  }

  const nameOfHost = ({ origin }: Pasted, marked: Marked[]) => {
    const [first] = new URL(origin).hostname.split('.');
    return /^(localhost|\d+|www|api|\[.*)$/.test(first) ? humanise(marked[0]?.words ?? 'office tool') : humanise(first);
  };

  async function shareRequest(line: string) {
    const request = readRequest(line);
    say();
    say(`${bold(request.method)} ${request.origin}/${plain(request.path.join('/'))}`);
    if (request.headers.length > 0) {
      say(dim(`${plain(request.headers.map(([name]) => name).join(', '))} stays on this computer.`));
    }
    say();
    const marked = await askMarked(request);
    const title = plain(await ask('What does it do?', guessTitle(request, marked)));
    const level = (await isYes('Does it only look something up?', request.method === 'GET')) ? 'look' : 'change';
    const sibling = office
      .config()
      .tools.find(({ actions }) => actions.some(({ url }) => new URL(url.split('{')[0]).origin === request.origin));
    const tool: ToolConfig = sibling ?? (await newTool(nameOfHost(request, marked), title));
    const isTaken = (candidate: string) => tool.actions.some((action) => action.name === candidate);
    const name = firstFree(plainName(title), MAX_NAME, isTaken);
    const { secrets, headersFromEnv } = placeSecrets(tool.slug, request.headers);
    const action = actionFrom(request, { marked, name, title, level, headersFromEnv });
    const isAnswering = await isWorking(action, secrets);
    if (isAnswering === null) return say('Not shared.');
    const isAdded = await office.shareTool({ ...tool, actions: [...tool.actions, action] }, secrets, isAnswering);
    say(`${bold(title)} is offered as part of ${bold(plain(tool.name))}.`);
    if (isAdded) say('It starts switched off. Turn it on in the browser, in the settings of the tool.');
    else sayNext();
  }

  async function newTool(usual: string, title: string): Promise<ToolConfig> {
    const name = plain(await ask('What is the tool called?', usual));
    return { slug: await freeSlug(name), name, description: `${title}, inside the office network.`, actions: [] };
  }

  async function isWorking(action: ToolConfig['actions'][number], secrets: Record<string, string>) {
    const outcome = await tryAction(action, secrets);
    if (!outcome) {
      say(dim(action.level === 'change' ? 'Not tried, because it changes something.' : 'Not tried yet.'));
      return undefined;
    }
    if (outcome.ok) {
      say(`It answered: ${dim(plain(clip(outcome.text)).slice(0, SHOWN_ANSWER))}`);
      return true;
    }
    say(`${outcome.problem} ${dim(plain(outcome.detail ?? '').slice(0, SHOWN_ANSWER))}`.trim());
    return (await isYes('Offer it anyway?', false)) ? false : null;
  }

  async function wholePaste(first: string) {
    let text = first;
    const isOpen = () => /[\\^`]$/.test(text) || (text.trimStart().startsWith('{') && !isJson(text));
    while (isOpen()) {
      const more = await read('  ');
      if (!more) break;
      text += `\n${more}`;
    }
    return text.trim();
  }

  async function handle(first: string) {
    const text = await wholePaste(first);
    const stop = /^stop\s+(.+)$/i.exec(text);
    const picked = /^[\d\s,]+$/.test(text)
      ? (text.match(/\d+/g) ?? []).map((number) => shown[Number(number) - 1])
      : null;
    if (!text) showStart();
    else if (stop) {
      const entry = shared().find(({ slug, name }) => [slug, name.toLowerCase()].includes(stop[1].toLowerCase()));
      const name = entry && (await office.stopSharing(entry.slug));
      say(name ? `${plain(name)} is no longer shared.` : 'Nothing with this name is shared.');
    } else if (picked) {
      for (const found of picked) {
        if (found) await shareServer(found, false);
        else say('This number is not in the list. Press Enter to see it again.');
      }
    } else if (text.startsWith('{')) {
      const found = serversIn(JSON.parse(text), 'pasted');
      if (found.length === 0) say('There is no MCP server in this text.');
      for (const each of found) await shareServer(each, false);
    } else if (isMcpAddress(text)) {
      await shareServer({ key: new URL(text).hostname.split('.')[0], run: { url: text, headers: {} } }, true);
    } else if (isRequest(text)) await shareRequest(text);
    else {
      const run = readRun(text);
      const key = 'command' in run ? (run.args.find((arg) => !arg.startsWith('-')) ?? run.command) : 'tool';
      await shareServer({ key: nameOfPackage(key), run }, true);
    }
  }

  return async () => {
    showStart();
    for (;;) {
      const line = await read(`\n${bold('>')} `);
      if (line === null) return;
      await handle(line).catch((error: unknown) => say(plain(messageOf(error))));
    }
  };
}

function deedsIn(titles: string[]) {
  const named = titles.slice(0, SHOWN_DEEDS).join(', ');
  const more = titles.length > SHOWN_DEEDS ? ` and ${titles.length - SHOWN_DEEDS} more` : '';
  return plain(`${named}${more}.`);
}

const nameOfPackage = (text: string) =>
  text
    .replace(/(.)@[^/]*$/, '$1')
    .split(/[\\/]/)
    .at(-1)
    ?.replace(/\.\w+$/, '') ?? text;

function isJson(text: string) {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}
