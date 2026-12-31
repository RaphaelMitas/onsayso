import { summaryOf } from '../convex/lib/actionAdvice.ts';
import { humanise, plural } from '../convex/lib/describe.ts';
import { firstFree, freeSlugs } from '../convex/lib/numbered.ts';
import { clip } from '../convex/lib/outcome.ts';
import type { Run, ToolConfig } from './config.ts';
import type { Marked, Pasted } from './curl.ts';
import { actionFrom, guessTitle, guessTool, readRequest, splitWords } from './curl.ts';
import type { Found } from './found.ts';
import { findServers, secretsOf, serversIn } from './found.ts';
import type { Office } from './office.ts';
import { tryAction } from './office.ts';
import { levelOf, MAX_NAME, openServer, plainName, titleOf } from './servers.ts';
import type { Terminal } from './terminal.ts';
import { bold, dim, messageOf, plain } from './terminal.ts';

const SHOWN_ANSWER = 160;
const SHOWN_DEEDS = 3;
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

type Setup = {
  terminal: Terminal;
  office: Office;
  mcpAddress: string;
  isSlugFree: (slug: string) => Promise<boolean>;
  offerToStay: () => Promise<void>;
};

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

export function openSharing({ terminal, office, mcpAddress, isSlugFree, offerToStay }: Setup) {
  const { say, ask, isYes, read } = terminal;
  let shown: Found[] = [];
  let hasOffered = false;

  const shared = () => [...office.config().servers, ...office.config().tools];

  async function freeSlug(name: string) {
    const used = new Set(shared().map(({ slug }) => slug));
    for (const slug of freeSlugs(name)) {
      if (!used.has(slug) && (await isSlugFree(slug))) return slug;
    }
    throw new Error('There is no free name for this tool.');
  }

  function showStart() {
    say();
    if (shared().length > 0) {
      const names = shared().map(({ name }) => plain(name));
      say(`${bold('Shared')}  ${names.join(', ')}  ${dim(`To end one, type: stop ${names[0]}`)}`);
      say();
    }
    say(bold(shared().length > 0 ? 'Share something else?' : 'What may your company use?'));
    say('Paste a web address from your tool that shows something, like http://wiki.local/search?q=holiday');
    say('Or type "program" for a program on this computer. Nothing is shared without your yes.');
    say(dim('For developers: a curl line or the command of an MCP server works too.'));
  }

  function showPrograms() {
    const known = new Set(office.config().servers.map(({ run }) => JSON.stringify(run)));
    shown = findServers().filter(({ run }) => !known.has(JSON.stringify(run)) && !isOnsayso(run));
    if (shown.length === 0) {
      return say('No AI app on this computer has a program set up. Paste the command that starts one instead.');
    }
    say('AI apps on this computer already use these programs. Only you see this list.');
    shown.forEach(({ key, app }, index) => {
      say(`${String(index + 1).padStart(3)}  ${plain(key)}  ${dim(`from ${app}`)}`);
    });
    say('Type a number. You are asked again before anything is shared.');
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
      const looks = tools.filter((tool) => levelOf(tool) === 'look').length;
      say(
        `${bold(name)} can do ${plural(tools.length, 'thing', 'things')}. ${looks} only ${looks === 1 ? 'looks' : 'look'} things up.`,
      );
      if (left > 0) say(`It has ${left} more. Only the first ${tools.length} are offered.`);
      const secrets = plain(secretsOf(run).join(', '));
      say(`Everyone who gets it works with the sign-in it has on this computer${secrets ? ` (${secrets})` : ''}.`);
      if (!(await isYes(`Share ${name} with your company?`, false))) {
        await server.close();
        return say('Not shared.');
      }
      const slug = await freeSlug(name);
      const description = summaryOf(plain(about?.description ?? '')) || deedsIn(tools.map(titleOf));
      await office.shareServer({ slug, name, description, run, names: {}, actions: [] }, server);
      await nowAdd();
    } catch (error) {
      await server.close();
      throw error;
    }
  }

  async function nowAdd() {
    say(`Now press ${bold('Add')} in your browser.`);
    if (hasOffered) return;
    hasOffered = true;
    await offerToStay();
  }

  async function pickPieces(pieces: Pasted['pieces'], likely: Pasted['pieces']) {
    const letterOf = (piece: Pasted['pieces'][number]) => LETTERS[pieces.indexOf(piece)];
    for (const piece of pieces) {
      say(`  ${letterOf(piece)}  ${plain(String(piece.value))}  ${dim(piece.name.replaceAll('_', ' '))}`);
    }
    for (;;) {
      const usual = likely.map(letterOf).join(' ') || 'none';
      const answer = await ask('Which ones change each time? The AI app fills them in. Letters, or "none":', usual);
      if (/^none$/i.test(answer)) return [];
      const words = [...new Set(answer.toLowerCase().split(/[\s,]+/))];
      const wrong = words.find((word) => !pieces.some((piece) => letterOf(piece) === word));
      if (wrong === undefined) return pieces.filter((piece) => words.includes(letterOf(piece)));
      say(`There is no letter "${plain(wrong)}" in the list.`);
    }
  }

  async function askMarked({ pieces: all }: Pasted): Promise<Marked[]> {
    const pieces = all.slice(0, LETTERS.length);
    if (pieces.length === 0) return [];
    const likely = pieces.filter(({ isLikely }) => isLikely);
    const isOnlyOne =
      likely.length === 1 &&
      (await isYes(`Does "${plain(String(likely[0].value))}" change each time? The AI app fills it in then.`, true));
    const picked = isOnlyOne ? likely : await pickPieces(pieces, likely.length === 1 ? [] : likely);
    const marked: Marked[] = [];
    for (const piece of picked) {
      const question = `What do people call "${plain(String(piece.value))}"?`;
      marked.push({ piece, words: plain(await ask(question, piece.name.replaceAll('_', ' '))) });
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

  async function shareRequest(line: string) {
    const request = readRequest(line);
    say();
    say(`${bold(request.method)} ${request.origin}/${plain(request.path.join('/'))}`);
    if (request.headers.length > 0) {
      say(dim(`${plain(request.headers.map(([name]) => name).join(', '))} stays on this computer.`));
    }
    say();
    const marked = await askMarked(request);
    const title = plain(await ask('What does it do, in a few words?', guessTitle(request, marked)));
    const level = (await isYes('Does it only look something up?', request.method === 'GET')) ? 'look' : 'change';
    const sibling = office
      .config()
      .tools.find(({ actions }) => actions.some(({ url }) => new URL(url.split('{')[0]).origin === request.origin));
    const tool: ToolConfig = sibling ?? (await newTool(humanise(guessTool(request)), title));
    const isTaken = (candidate: string) => tool.actions.some((action) => action.name === candidate);
    const name = firstFree(plainName(title), MAX_NAME, isTaken);
    const { secrets, headersFromEnv } = placeSecrets(tool.slug, request.headers);
    const action = actionFrom(request, { marked, name, title, level, headersFromEnv });
    const isAnswering = await isWorking(action, secrets);
    if (level === 'look' && marked.length > 0) say(dim('What you pasted goes along as an example, to try it out.'));
    if (!(await isYes(`Share "${title}" with your company?`, isAnswering !== false))) return say('Not shared.');
    const isAdded = await office.shareTool({ ...tool, actions: [...tool.actions, action] }, secrets, isAnswering);
    if (isAdded) say(`It is part of ${bold(plain(tool.name))} now, and switched off. Turn it on there, under Actions.`);
    else await nowAdd();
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
    return false;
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
    else if (/^programs?$/i.test(text)) showPrograms();
    else if (/^background$/i.test(text)) await offerToStay();
    else if (stop) {
      const entry = shared().find(({ slug, name }) => [slug, name.toLowerCase()].includes(stop[1].toLowerCase()));
      const name = entry && (await office.stopSharing(entry.slug));
      say(name ? `${plain(name)} is no longer shared.` : 'Nothing with this name is shared.');
    } else if (picked) {
      for (const found of picked) {
        if (found) await shareServer(found, false);
        else say('This number is not in the list. Type "program" to see it.');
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
    if (shared().length > 0) hasOffered = true;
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
