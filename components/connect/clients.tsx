import type { ReactNode } from 'react';

const NAME = 'onsayso';
const KEY_PLACEHOLDER = 'YOUR_KEY';

export const FIRST_MESSAGE = 'What can I use here, and what could I ask for?';

export const clients = [
  { value: 'claude', label: 'Claude', detail: 'Web, desktop, phone' },
  { value: 'chatgpt', label: 'ChatGPT', detail: 'Web, desktop, phone' },
  { value: 'cursor', label: 'Cursor', detail: 'Code editor' },
  { value: 'code', label: 'Claude Code', detail: 'In the terminal' },
  { value: 'other', label: 'Another one', detail: 'Any app that takes an address' },
] as const;

export type Client = (typeof clients)[number]['value'];

export type Chosen = (typeof clients)[number];

export const clientWith = (value: string | null) => clients.find((client) => client.value === value);

export type Place = { hasSignIn: boolean; isLocal: boolean };
export type Setup = Place & { address: string; key: string | null; isPreview?: boolean };
export type Step = {
  text: ReactNode;
  code?: { label: string; text: string };
  button?: { label: string; href: string };
};
type Guide = { steps: Step[]; byHand?: Step[]; note?: string };

export const placeOf = ({ address, hasSignIn }: { address: string; hasSignIn: boolean }): Place => ({
  hasSignIn,
  isLocal: ['127.0.0.1', 'localhost'].includes(new URL(address).hostname),
});

const COMPANY_ADDRESS = 'https://tools.your-company.com/mcp';

const worksOnTheWeb = (client: Client) => client === 'claude' || client === 'chatgpt';

export function obstacleFor(client: Chosen, { isLocal, hasSignIn }: Place, isDemo: boolean) {
  if (isLocal && worksOnTheWeb(client.value)) {
    return isDemo
      ? `This is a demo, so ${client.label} can’t connect here. In your company you would do this:`
      : `This address only exists on this computer, so ${client.label} can’t reach it. Once it is online, you do this:`;
  }
  if (client.value === 'chatgpt' && !hasSignIn) {
    return isDemo
      ? 'ChatGPT needs a real sign-in, and this demo has none. In your company you would do this:'
      : 'ChatGPT needs a sign-in through the browser, and that is not set up here yet. An admin can do that. Then you do this:';
  }
  return null;
}

export const previewOf = (client: Client) =>
  guides[client]({ address: COMPANY_ADDRESS, hasSignIn: true, isLocal: false, key: null, isPreview: true });

const link = (href: string, text: string, isPreview = false) =>
  isPreview ? (
    <strong className="font-medium">{text}</strong>
  ) : (
    <a href={href} target="_blank" rel="noreferrer" className="font-medium text-accent underline underline-offset-3">
      {text}
    </a>
  );

const signIn: Step = { text: 'Press “Connect” and sign in with your work account.' };

function claude({ address, hasSignIn, key, isPreview }: Setup): Guide {
  const open: Step = {
    text: <>Open {link('https://claude.ai/customize/connectors', 'Connectors in Claude', isPreview)}.</>,
  };
  const add: Step = {
    text: 'Choose “Add”, then “Add custom connector”, and paste this address.',
    code: { label: 'Address', text: address },
  };
  if (hasSignIn) {
    return {
      steps: [open, add, signIn],
      note: 'In a Team or Enterprise plan, an owner adds the address once under Organization settings, Connectors. Everyone else only presses “Connect”.',
    };
  }
  return {
    steps: [
      open,
      add,
      {
        text: 'As the sign-in method choose “API key”, send it as “Authorization: Bearer”, and paste your key.',
        code: { label: 'Your key', text: key ?? KEY_PLACEHOLDER },
      },
    ],
    note: 'Only do this in your own Claude account. With a connector for the whole team, everyone would act as you.',
  };
}

function chatgpt({ address, isPreview }: Setup): Guide {
  return {
    steps: [
      {
        text: (
          <>
            Open {link('https://chatgpt.com/plugins', 'Plugins in ChatGPT', isPreview)}, press the plus and choose “Add
            custom MCP server”.
          </>
        ),
      },
      {
        text: 'Give it a name, paste this address as the server URL and choose “OAuth” for the sign-in.',
        code: { label: 'Address', text: address },
      },
      { text: 'Choose “Create as a plugin”, install it and sign in with your work account.' },
      { text: 'In a chat, type @ and pick it.' },
    ],
    note: 'In a company workspace, an admin may have to add it or allow it first.',
  };
}

function cursor({ address, hasSignIn, key }: Setup): Guide {
  const server = hasSignIn
    ? { url: address }
    : { url: address, headers: { Authorization: `Bearer ${key ?? KEY_PLACEHOLDER}` } };
  const config = encodeURIComponent(btoa(JSON.stringify(server)));
  const confirm: Step = hasSignIn
    ? { text: 'Cursor asks you to sign in, in the browser, with your work account.' }
    : { text: 'Cursor asks if it may add this. Say yes.' };
  return {
    steps: [
      {
        text: 'Press this button on the computer where you use Cursor.',
        button: {
          label: 'Add to Cursor',
          href: `cursor://anysphere.cursor-deeplink/mcp/install?name=${NAME}&config=${config}`,
        },
      },
      confirm,
    ],
    byHand: [
      {
        text: (
          <>
            Open the file <code className="font-mono text-[13px]">~/.cursor/mcp.json</code>, add this and restart
            Cursor. Create the file if it is not there.
          </>
        ),
        code: { label: 'Cursor settings', text: JSON.stringify({ mcpServers: { [NAME]: server } }, null, 2) },
      },
    ],
  };
}

function code({ address, hasSignIn, key }: Setup): Guide {
  const add = `claude mcp add --transport http --scope user ${NAME} ${address}`;
  const run = (text: string): Step => ({ text: 'Run this in a terminal.', code: { label: 'Command', text } });
  return {
    steps: hasSignIn
      ? [run(add), { text: 'Start Claude Code, type /mcp, pick onsayso and sign in with your work account.' }]
      : [
          run(`${add} --header "Authorization: Bearer ${key ?? KEY_PLACEHOLDER}"`),
          { text: 'Start Claude Code. If it was already running, start it again.' },
        ],
  };
}

function other({ address, hasSignIn, key }: Setup): Guide {
  return {
    steps: [
      {
        text: 'Look for “MCP server” or “custom connector” in the settings of your AI app, and add this address.',
        code: { label: 'Address', text: address },
      },
      hasSignIn
        ? { text: 'Sign in with your work account when it asks.' }
        : {
            text: 'Add this header.',
            code: { label: 'Header', text: `Authorization: Bearer ${key ?? KEY_PLACEHOLDER}` },
          },
    ],
  };
}

export const guides = { claude, chatgpt, cursor, code, other } satisfies Record<Client, (setup: Setup) => Guide>;
