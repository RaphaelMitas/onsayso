import type { ReactNode } from 'react';

const NAME = 'knowledge-library';
const KEY_PLACEHOLDER = 'YOUR_KEY';

type Step = { text: ReactNode; code?: { label: string; text: string } };
type Setup = { address: string; hasSignIn: boolean; key: string | null };
type Guide = { steps: Step[]; note?: string };

export const clients = [
  { value: 'claude', label: 'Claude' },
  { value: 'chatgpt', label: 'ChatGPT' },
  { value: 'cursor', label: 'Cursor' },
  { value: 'code', label: 'Claude Code' },
  { value: 'other', label: 'Other' },
] as const;

export type Client = (typeof clients)[number]['value'];

const link = (href: string, text: string) => (
  <a href={href} target="_blank" rel="noreferrer" className="font-medium text-accent underline underline-offset-3">
    {text}
  </a>
);

function claude({ address, hasSignIn }: Setup): Guide {
  const open: Step = { text: <>Open {link('https://claude.ai/customize/connectors', 'Connectors in Claude')}.</> };
  const add: Step = {
    text: 'Choose “Add”, then “Add custom connector”, and paste this address.',
    code: { label: 'Address', text: address },
  };
  return hasSignIn
    ? {
        steps: [open, add, { text: 'Press “Connect” and sign in with your work account.' }],
        note: 'In a Team or Enterprise plan, an owner adds the address once under Organization settings, Connectors. Everyone else only presses “Connect”.',
      }
    : {
        steps: [
          open,
          add,
          {
            text: 'As the sign-in method choose “API key”. Paste your personal key and send it as “Authorization: Bearer”.',
          },
        ],
        note: 'Only do this in your own Claude account. With a connector for the whole team, everyone would act as you.',
      };
}

function chatgpt({ address, hasSignIn }: Setup): Guide {
  if (!hasSignIn) {
    return {
      steps: [],
      note: 'ChatGPT needs a sign-in through the browser, and that is not set up here yet. Ask an admin, or use another agent with a personal key.',
    };
  }
  return {
    steps: [
      {
        text: (
          <>
            Open {link('https://chatgpt.com/plugins', 'Plugins in ChatGPT')}, press the plus and choose “Add custom MCP
            server”.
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
  return {
    steps: [
      {
        text: (
          <>
            Open the file <code className="font-mono text-[13px]">~/.cursor/mcp.json</code> and add this. Create the
            file if it is not there.
          </>
        ),
        code: { label: 'Cursor settings', text: JSON.stringify({ mcpServers: { [NAME]: server } }, null, 2) },
      },
      {
        text: hasSignIn
          ? 'Restart Cursor. It asks you to sign in, in the browser, with your work account.'
          : 'Restart Cursor.',
      },
    ],
  };
}

function code({ address, hasSignIn, key }: Setup): Guide {
  const add = `claude mcp add --transport http --scope user ${NAME} ${address}`;
  return hasSignIn
    ? {
        steps: [
          { text: 'Run this in a terminal.', code: { label: 'Command', text: add } },
          { text: 'Start Claude Code, type /mcp, pick knowledge-library and sign in with your work account.' },
        ],
      }
    : {
        steps: [
          {
            text: 'Run this in a terminal.',
            code: { label: 'Command', text: `${add} --header "Authorization: Bearer ${key ?? KEY_PLACEHOLDER}"` },
          },
          { text: 'Start Claude Code. Type /mcp to see that it is connected.' },
        ],
      };
}

function other({ address, hasSignIn, key }: Setup): Guide {
  return {
    steps: [
      {
        text: 'Look for “MCP server” or “custom connector” in the settings of your agent, and add this address.',
        code: { label: 'Address', text: address },
      },
      hasSignIn
        ? { text: 'Sign in with your work account when it asks.' }
        : {
            text: 'Add this header.',
            code: { label: 'Header', text: `Authorization: Bearer ${key ?? KEY_PLACEHOLDER}` },
          },
    ],
    note: hasSignIn
      ? 'If your agent can’t sign in through the browser, create a personal key below and use that.'
      : undefined,
  };
}

export const guides = { claude, chatgpt, cursor, code, other } satisfies Record<Client, (setup: Setup) => Guide>;
