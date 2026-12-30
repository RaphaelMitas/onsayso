import { Client, StreamableHTTPClientTransport, UnauthorizedError } from '@modelcontextprotocol/client';
import type { CallToolResult, Tool } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { humanise } from '../convex/lib/describe.ts';
import { TOOL_ANSWERS_WITHIN_MS } from '../convex/lib/jobTimes.ts';
import { firstFree } from '../convex/lib/numbered.ts';
import type { Outcome } from '../convex/lib/outcome.ts';
import { clip } from '../convex/lib/outcome.ts';
import type { Run, ServerConfig } from './config.ts';
import { MAX_DETAIL, neverArrived, UNCLEAR } from './send.ts';

const STARTS_WITHIN_MS = 120_000;
export const MAX_NAME = 30;
const MAX_DESCRIPTION = 2000;
const MAX_ACTIONS = 100;

type Names = ServerConfig['names'];

const levelOf = ({ annotations }: Tool) =>
  annotations?.readOnlyHint === true && annotations.destructiveHint !== true ? 'look' : 'change';

export const titleOf = ({ title, annotations, name }: Tool) => title ?? annotations?.title ?? humanise(name);

export const plainName = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'action';

export function namesFor(tools: string[], known: Names): Names {
  const names = new Map(Object.entries(known));
  for (const tool of tools) {
    if ([...names.values()].includes(tool)) continue;
    names.set(
      firstFree(plainName(tool), MAX_NAME, (name) => names.has(name)),
      tool,
    );
  }
  return Object.fromEntries(names);
}

export function actionsFrom(tools: Tool[], names: Names) {
  const byTool = new Map(Object.entries(names).map(([name, tool]) => [tool, name]));
  return tools.flatMap((tool) => {
    const name = byTool.get(tool.name);
    if (!name) return [];
    return [
      {
        name,
        title: titleOf(tool),
        description: (tool.description ?? '').slice(0, MAX_DESCRIPTION),
        level: levelOf(tool),
        inputSchema: JSON.stringify(tool.inputSchema),
      } as const,
    ];
  });
}

export function outcomeFrom({ content, isError }: CallToolResult): Outcome {
  const text = content
    .map((part) => (part.type === 'text' ? part.text : `[It also sent something that is not text: ${part.type}]`))
    .join('\n');
  if (isError) return { ok: false, problem: 'The tool answered with an error.', detail: text.slice(0, MAX_DETAIL) };
  return { ok: true, text: clip(text) || 'Done.' };
}

function wayTo(run: Run) {
  if ('url' in run) {
    const requestInit = { headers: run.headers, redirect: 'error' } as const;
    return { transport: new StreamableHTTPClientTransport(new URL(run.url), { requestInit }), lastWords: () => '' };
  }
  const transport = new StdioClientTransport({ ...run, stderr: 'pipe' });
  let words = '';
  transport.stderr?.on('data', (chunk) => {
    words = `${words}${chunk}`.slice(-MAX_DETAIL);
  });
  return { transport, lastWords: () => words.trim().split('\n').at(-1) ?? '' };
}

function whyNot(run: Run, error: unknown) {
  if ('url' in run) {
    return neverArrived(error)
      ? 'Nothing answers at this address.'
      : 'There is no MCP server that answers at this address.';
  }
  const isUnknown = error instanceof Error && 'code' in error && error.code === 'ENOENT';
  if (isUnknown) return `This computer does not know the command "${run.command}".`;
  return 'This command starts, but it is no MCP server.';
}

export function openServer(run: Run) {
  let current: Promise<Client> | null = null;
  let onChanged = () => {};

  async function start() {
    const client = new Client(
      { name: 'onsayso', version: '1' },
      { listChanged: { tools: { autoRefresh: false, onChanged: () => onChanged() } } },
    );
    client.onclose = () => {
      current = null;
    };
    const { transport, lastWords } = wayTo(run);
    try {
      await client.connect(transport, { timeout: STARTS_WITHIN_MS });
      return client;
    } catch (error) {
      await client.close().catch(() => {});
      if (error instanceof UnauthorizedError) throw new Error('It wants a sign-in of its own, which cannot be shared.');
      throw new Error(lastWords() || whyNot(run, error));
    }
  }

  const connected = () => {
    current ??= start().catch((error: unknown) => {
      current = null;
      throw error;
    });
    return current;
  };

  return {
    watch: (told: () => void) => {
      onChanged = told;
    },
    list: async () => {
      const client = await connected();
      const { tools } = await client.listTools();
      return { about: client.getServerVersion(), tools: tools.slice(0, MAX_ACTIONS), left: tools.length - MAX_ACTIONS };
    },
    call: async (tool: string, input: Record<string, unknown>, level: 'look' | 'change'): Promise<Outcome> => {
      const client = await connected().catch(() => null);
      if (!client) return { ok: false, problem: 'The connector cannot start this tool, so nothing happened.' };
      try {
        return outcomeFrom(
          await client.callTool({ name: tool, arguments: input }, { timeout: TOOL_ANSWERS_WITHIN_MS }),
        );
      } catch (error) {
        const detail = error instanceof Error ? error.message.slice(0, MAX_DETAIL) : undefined;
        if (level === 'look') return { ok: false, problem: 'The tool did not answer.', detail };
        return { ok: false, ended: 'unknown', problem: `The tool did not answer. ${UNCLEAR}`, detail };
      }
    },
    close: async () => await (await current?.catch(() => null))?.close(),
  };
}

export type Server = ReturnType<typeof openServer>;
