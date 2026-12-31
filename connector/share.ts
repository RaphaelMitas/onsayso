import { summaryOf } from '../convex/lib/actionAdvice.ts';
import { humanise, plural } from '../convex/lib/describe.ts';
import { firstFree, freeSlugs } from '../convex/lib/numbered.ts';
import type { Address, Changing } from './address.ts';
import { lookUpAt, readAddress, shownWith } from './address.ts';
import type { Config, Run } from './config.ts';
import type { Found } from './found.ts';
import { findServers } from './found.ts';
import type { Office } from './office.ts';
import { requestFor, send } from './send.ts';
import { levelOf, MAX_NAME, openServer, plainName, titleOf } from './servers.ts';
import type { Terminal } from './terminal.ts';
import { bold, dim, messageOf, plain } from './terminal.ts';

const SHOWN_ANSWER = 160;
const SHOWN_DEEDS = 3;
const BY_HAND = 'describe it by hand: github.com/RaphaelMitas/onsayso, “Office tools”.';
const whileOpen = {
  on: 'It runs in the background, so you can close this window.',
  off: 'It works while this window is open. Closing it stops the sharing.',
  never: 'On Linux and Windows this window has to stay open. Closing it stops the sharing.',
};

type SignIn = { secrets: Config['secrets']; headersFromEnv: Record<string, string> };
type Setup = {
  terminal: Terminal;
  office: Office;
  folder: string;
  mcpAddress: string;
  inBackground: keyof typeof whileOpen;
  isSlugFree: (slug: string) => Promise<boolean>;
  offerToStay: (last?: string) => Promise<void>;
  turnOff: () => Promise<void>;
};

export function openSharing(setup: Setup) {
  const { terminal, office, folder, mcpAddress, inBackground, isSlugFree, offerToStay, turnOff } = setup;
  const { say, ask, askHidden, isYes, choose } = terminal;
  const shared = () => [...office.config().servers, ...office.config().tools];
  let hasOffered = shared().length > 0;

  async function freeSlug(name: string) {
    const used = new Set(shared().map(({ slug }) => slug));
    for (const slug of freeSlugs(name)) {
      if (!used.has(slug) && (await isSlugFree(slug))) return slug;
    }
    throw new Error('There is no free name for this tool.');
  }

  async function nowAdd() {
    const last = `Now press ${bold('Add')} in your browser.`;
    if (hasOffered) return say(last);
    hasOffered = true;
    await offerToStay(last);
  }

  async function agreesToShare(name: string, usual: boolean) {
    say('Once shared, it shows up in the app. Nobody can use it until it is opened for them there.');
    return await isYes(`Share “${bold(name)}”?`, usual);
  }

  const isOnsayso = (run: Run) =>
    ('url' in run ? [run.url] : run.args).some((text) => text.replace(/\/$/, '') === mcpAddress);

  async function shareProgram() {
    const known = new Set(office.config().servers.map(({ run }) => JSON.stringify(run)));
    const found = findServers().filter(({ run }) => !known.has(JSON.stringify(run)) && !isOnsayso(run));
    const howTo = `Set it up in Claude, Cursor or VS Code on this computer first, or ${BY_HAND}`;
    if (found.length === 0) return say(`No AI app on this computer has a program yet. ${howTo}`);
    const names = found.map(({ key, app }) => `${plain(key)}  ${dim(`from ${app}`)}`);
    const [picked] = await choose('Which program? Only you see this list.', [...names, 'None of these']);
    if (!found[picked]) return say(howTo);
    await startProgram(found[picked]);
  }

  async function startProgram({ key, run, app }: Found) {
    const called = plain(key);
    const where = 'url' in run ? `It is at ${new URL(run.url).host}` : `It runs "${plain(run.command)}"`;
    say(`${where}, the way it is set up in ${app}.`);
    if (!(await isYes(`Start ${bold(called)} now, to see what it can do?`, false))) return say('Not started.');
    say(dim('Starting it. The first time can take a minute.'));
    const server = openServer(run);
    try {
      const { about, tools, left } = await server.list();
      if (tools.length === 0) throw new Error('It started, but it can do nothing for AI apps.');
      const name = humanise(called);
      const looks = tools.filter((tool) => levelOf(tool) === 'look').length;
      const more = left > 0 ? ` It has ${left} more, only the first ${tools.length} can be shared.` : '';
      say(`${bold(name)} can do ${plural(tools.length, 'thing', 'things')}, ${looks} of them only look up.${more}`);
      say('Everyone who gets it uses it the way it is signed in on this computer.');
      if (!(await agreesToShare(name, false))) throw new Error('Not shared.');
      const description = summaryOf(plain(about?.description ?? '')) || deedsIn(tools.map(titleOf));
      const entry = { slug: await freeSlug(name), name, description, run, names: {}, actions: [] };
      await office.shareServer(entry, server);
    } catch (error) {
      await server.close();
      throw error;
    }
    await nowAdd();
  }

  async function askSignIn({ host }: Address): Promise<SignIn> {
    say(`You type it here next. It is saved as readable text on this computer, in ${folder}.`);
    say('Only your user on this computer can open that file. It is not sent to the app.');
    const [way] = await choose('What do you have?', [
      'A user name and a password',
      'A key with a name, for example X-Office-Key',
      'A token',
    ]);
    const user = way === 0 ? await ask('User name:') : '';
    const header = way === 1 ? await ask('Name of the key:') : 'Authorization';
    if (!/^[\w-]+$/.test(header)) throw new Error('The name of a key has only letters, digits and dashes.');
    if (/^cookie$/i.test(header)) throw new Error('A cookie is your own sign-in, so everyone would act as you.');
    const typed = await askHidden(`${['Password', 'Key', 'Token'][way]} (you will not see it):`);
    const basic = `Basic ${Buffer.from(`${user}:${typed}`).toString('base64')}`;
    const saved = office.config().secrets;
    const base = `${host}_${header}`.toUpperCase().replace(/\W+/g, '_');
    const variable = firstFree(base, base.length + 3, (name) => name in saved);
    const value = [basic, typed, `Bearer ${typed}`][way];
    return { secrets: { [variable]: value }, headersFromEnv: { [header]: variable } };
  }

  async function lookAround(address: Address, known: SignIn['headersFromEnv']): Promise<SignIn | null> {
    let signIn: SignIn = { secrets: {}, headersFromEnv: known };
    for (;;) {
      say(dim(`Looking at ${shownWith(address)}`));
      const about = { name: 'look', title: 'Look', headersFromEnv: signIn.headersFromEnv };
      const env = { ...process.env, ...office.config().secrets, ...signIn.secrets };
      const request = requestFor(lookUpAt(address, [], about), { input: {}, person: 'connector-check', env });
      const answers: Response[] = [];
      const outcome = await send(request, 'look', (response) => answers.push(response));
      const answer = answers.at(0);
      if (answer && [401, 403].includes(answer.status)) {
        const hasTried = Object.keys(signIn.headersFromEnv).length > 0;
        say(hasTried ? 'It did not accept that password or key.' : 'It wants a password or key.');
        if (!(await isYes(hasTried ? 'Do you have another one?' : 'Do you have one?', true))) return null;
        signIn = await askSignIn(address);
        continue;
      }
      const isPage = answer?.headers.get('content-type')?.includes('html') === true;
      const movedTo = answer?.headers.get('location');
      if (outcome.ok) say(`It answered: ${dim(plain(outcome.text).slice(0, SHOWN_ANSWER))}`);
      else if (movedTo) say(`It sends you on to ${plain(movedTo)}. Often that is the page to sign in.`);
      else say(plain([outcome.problem, outcome.detail].join(' ')).slice(0, SHOWN_ANSWER));
      if (outcome.ok && isPage) say('This is a web page made for people. AI apps get its code, not what you see.');
      const isGood = outcome.ok && !isPage;
      const [next] = await choose(
        isGood
          ? 'Is that the answer you expected?'
          : outcome.ok
            ? 'Share it anyway?'
            : 'Not shared like this. What now?',
        [outcome.ok ? 'Yes, go on' : 'Try again', 'It needs a password or key', 'No, stop here'],
        { usual: isGood || !outcome.ok ? '1' : '3' },
      );
      if (next === 2) return null;
      if (next === 1) signIn = await askSignIn(address);
      else if (outcome.ok) return signIn;
    }
  }

  async function askChanging(address: Address): Promise<Changing[]> {
    const parts = address.parts.filter(({ canChange }) => canChange).reverse();
    if (parts.length === 0) return [];
    const picked = await choose(
      'Which part changes? The AI app fills it in each time.',
      [...parts.map((part) => `${bold(plain(part.value))}  ${shownWith(address, part)}`), 'Nothing changes'],
      { isMany: true },
    );
    const changing: Changing[] = [];
    for (const part of picked.flatMap((index) => parts[index] ?? [])) {
      changing.push({ part, words: await ask(whatIs(part.value), part.name) });
    }
    return changing;
  }

  async function shareAddress() {
    say();
    say('This way AI apps can only look things up.');
    say(dim(`To let them change something, share a program, or ${BY_HAND}`));
    const address = readAddress(await ask('Paste the address you open in your browser:'));
    const sibling = office
      .config()
      .tools.find(({ actions }) => actions.some(({ url }) => new URL(url.split('{')[0]).origin === address.origin));
    const signIn = await lookAround(address, sibling?.actions[0].headersFromEnv ?? {});
    if (!signIn) return say('Not shared.');
    const changing = await askChanging(address);
    const [host] = new URL(address.origin).hostname.split('.');
    const usual = /^(localhost|\d+|\[.*)$/.test(host) ? '' : humanise(host);
    const toolName = sibling?.name ?? (await ask('What is the tool called?', usual));
    const by = changing.map(({ words }) => words).join(' and ');
    const usualTitle = by ? `Look up ${toolName} by ${by}` : `See what is in ${toolName}`;
    const title = await ask('What do AI apps do there, in a few words?', usualTitle);
    const actions = sibling?.actions ?? [];
    const name = firstFree(plainName(title), MAX_NAME, (wanted) => actions.some((action) => action.name === wanted));
    const action = lookUpAt(address, changing, { name, title, headersFromEnv: signIn.headersFromEnv });
    if (changing.length > 0) say(dim('What you pasted goes along as an example, to try it out in the browser.'));
    if (Object.keys(signIn.headersFromEnv).length > 0) {
      say('Everyone who gets it uses this password or key, without seeing it. It stays on this computer.');
    }
    if (!(await agreesToShare(title, true))) return say('Not shared.');
    const description = `${title}, inside the office network.`;
    const tool = sibling ?? { slug: await freeSlug(toolName), name: toolName, description, actions };
    if (await office.shareTool({ ...tool, actions: [...actions, action] }, signIn.secrets)) {
      return say(`It is part of ${bold(plain(tool.name))} now, and off. Turn it on there, under Actions.`);
    }
    await nowAdd();
  }

  async function stopOne() {
    const all = shared();
    const [picked] = await choose('What should nobody use any more?', [
      ...all.map(({ name }) => plain(name)),
      'Keep all of them',
    ]);
    if (!all[picked]) return;
    await office.stopSharing(all[picked].slug);
    say(`${plain(all[picked].name)} is no longer shared.`);
  }

  async function askOnce() {
    const names = shared().map(({ name }) => plain(name));
    const isSharing = names.length > 0;
    const end = isSharing ? 'Stop sharing and end' : 'End';
    const choices = [
      {
        label: `Share something with an address  ${dim('like http://wiki.local/search?q=holiday')}`,
        act: shareAddress,
      },
      { label: 'Share a program on this computer', act: shareProgram },
      ...(isSharing ? [{ label: `Take away ${names.join(', ')}`, act: stopOne }] : []),
      ...(isSharing && inBackground === 'off'
        ? [{ label: 'Keep it running when this window closes', act: offerToStay }]
        : []),
      { label: inBackground === 'on' ? 'Turn it off' : end, act: turnOff },
    ];
    say();
    say(isSharing ? `Shared: ${bold(names.join(', '))}. ${whileOpen[inBackground]}` : 'Nothing is shared from here.');
    const [picked] = await choose(
      isSharing ? 'What next?' : 'What do you want to share?',
      choices.map(({ label }) => label),
    );
    await choices[picked].act();
  }

  return async () => {
    while (!terminal.isClosed()) await askOnce().catch((error: unknown) => say(plain(messageOf(error))));
  };
}

function whatIs(value: string) {
  const example = /^\d+$/.test(value)
    ? 'an order number'
    : /^\d+\D\d+\D\d+$/.test(value)
      ? 'a day'
      : 'a name or a room';
  return `"${plain(value)}" changes each time. What kind of thing is it, for example ${example}?`;
}

function deedsIn(titles: string[]) {
  const named = titles.slice(0, SHOWN_DEEDS).join(', ');
  const more = titles.length > SHOWN_DEEDS ? ` and ${titles.length - SHOWN_DEEDS} more` : '';
  return `${named}${more}.`;
}
