import type { Tool } from '@modelcontextprotocol/server';
import {
  createMcpHandler,
  isLegacyRequest,
  McpServer,
  WebStandardStreamableHTTPServerTransport,
} from '@modelcontextprotocol/server';
import { ConvexError } from 'convex/values';
import { z } from 'zod';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import type { ActionCtx } from './_generated/server';
import { httpAction } from './_generated/server';
import { carryOut } from './calls';
import type { Agent } from './lib/gateway';
import { appLink } from './lib/links';
import { limits } from './lib/limits';
import { identify } from './mcpAuth';

type Session = { ctx: ActionCtx; personId: Id<'people'>; person: string; company: string; agent: Agent };
type Reply = { content: { type: 'text'; text: string }[]; isError?: boolean };

const WAIT_MS = 25_000;
const POLL_MS = 1000;

const reply = (text: string): Reply => ({ content: [{ type: 'text', text }] });
const problem = (text: string): Reply => ({ ...reply(text), isError: true });

const findTools = z.object({
  words: z.string().default('').describe('What you want to do or the name of a tool. Leave empty for all tools.'),
});
const requestAccess = z.object({
  tool: z.string().describe('The short name of the tool from find_tools, for example "billing".'),
  level: z.enum(['look', 'change']).describe('"look" to look things up, "change" to also change things.'),
  reason: z.string().min(1).describe('What the person needs it for, in one plain sentence. The owner reads this.'),
});
const waitFor = z.object({ id: z.string().describe('The id from request_access or from an action that needs an OK.') });
const runAction = z.object({
  action: z.string().describe('The name of the action from find_tools.'),
  input: z.record(z.string(), z.unknown()).default({}).describe('The input of the action.'),
});

const builtIn: Tool[] = [
  {
    name: 'find_tools',
    title: 'Find tools',
    description:
      'Find tools of the company, open and locked, with what they can do and who decides about them. Use this when you miss a tool.',
    inputSchema: schemaOf(findTools),
    annotations: { readOnlyHint: true },
  },
  {
    name: 'request_access',
    title: 'Request access',
    description:
      'Ask the owner of a locked tool to open it for the person you work for. Ask for the lowest level that is enough.',
    inputSchema: schemaOf(requestAccess),
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: 'wait_for',
    title: 'Wait for a decision',
    description:
      'Wait for the answer to a request, or for the OK and the result of an action. Returns after at most 25 seconds. A result is handed over once.',
    inputSchema: schemaOf(waitFor),
    annotations: { readOnlyHint: true },
  },
  {
    name: 'run_action',
    title: 'Run an action by name',
    description:
      'Run an action that find_tools shows as usable but that is not in your tool list yet, for example right after access was opened. The same rules apply.',
    inputSchema: schemaOf(runAction),
    annotations: { readOnlyHint: false },
  },
];

function schemaOf(schema: z.ZodType): Tool['inputSchema'] {
  return JSON.parse(JSON.stringify(z.toJSONSchema(schema, { io: 'input' })));
}

function instructions({ person, company }: Session) {
  return [
    `These are the tools of ${company}. You work for ${person} and can use exactly what ${person} can use. Every action is recorded with their name and yours.`,
    'If something is missing, call find_tools. A locked tool can be requested with request_access: give a true and short reason, show the person the link, then call wait_for.',
    'Some changes need an OK first. You then get a link and an id. Show the person the link and call wait_for with the id. It runs once they agree, so never send the same action again.',
    'If an answer says it is not clear whether something went through, do not repeat it. Ask the person to look in the tool.',
  ].join('\n');
}

async function listTools({ ctx, personId }: Session): Promise<Tool[]> {
  const actions = await ctx.runQuery(internal.mcpData.actions, { personId });
  return [
    ...builtIn,
    ...actions.map(({ name, title, description, inputSchema, isLook }) => ({
      name,
      title,
      description,
      inputSchema: JSON.parse(inputSchema),
      annotations: { title, readOnlyHint: isLook },
    })),
  ];
}

async function run({ ctx, personId, person, agent }: Session, name: string, input: unknown) {
  const started = await ctx.runMutation(internal.calls.start, {
    personId,
    agent,
    name,
    input: JSON.stringify(input ?? {}),
  });
  if (started.type === 'refused') {
    const { locked } = started;
    return problem(
      locked
        ? `${started.problem} To ask for it, call request_access with tool "${locked.slug}", level "${locked.level}" and a reason.`
        : started.problem,
    );
  }
  if (started.type === 'ask') {
    const link = appLink(`/checks/${started.checkId}`);
    return reply(
      `This needs an OK from ${person} and has not happened yet: ${started.confirmLabel}\nShow ${person} this link: ${link}\nThen call wait_for with id "${started.checkId}". Do not send the action again.`,
    );
  }
  const outcome = await carryOut(ctx, started.run);
  return outcome.ok ? reply(outcome.text) : problem([outcome.problem, outcome.detail].filter(Boolean).join('\n'));
}

async function wait({ ctx, personId }: Session, id: string) {
  const until = Date.now() + WAIT_MS;
  for (;;) {
    const progress = await ctx.runQuery(internal.mcpData.progress, { personId, id });
    if (progress.type === 'missing') return problem(`There is nothing to wait for with the id "${id}".`);
    if (progress.type === 'waiting') {
      if (Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        continue;
      }
      return reply(`Still waiting. ${progress.text} Call wait_for again, or go on and come back later.`);
    }
    const answer = progress.ok ? reply : problem;
    if (progress.type === 'decided') return answer(progress.text);
    const result = await ctx.runMutation(internal.checks.pickUp, { personId, checkId: progress.checkId });
    if (result !== null) return answer(`${progress.text}\n${result}`);
    return answer(progress.ok ? `${progress.text} The result was already handed over.` : progress.text);
  }
}

async function callTool(session: Session, name: string, input: unknown) {
  const { ctx, personId, agent } = session;
  if (name === 'find_tools') {
    const found = await ctx.runQuery(internal.mcpData.find, { personId, ...findTools.parse(input ?? {}) });
    return reply(JSON.stringify(found, null, 2));
  }
  if (name === 'request_access') {
    const { tool: slug, ...rest } = requestAccess.parse(input);
    const asked = await ctx.runMutation(internal.mcpData.ask, { personId, agent: agent.name, slug, ...rest });
    return reply(
      `Asked ${asked.owner} to open ${asked.tool}.\nShow the person this link, ${asked.owner} can decide there: ${asked.link}\nNow call wait_for with id "${asked.requestId}".`,
    );
  }
  if (name === 'wait_for') return await wait(session, waitFor.parse(input).id);
  if (name === 'run_action') {
    const { action, input: actionInput } = runAction.parse(input);
    return await run(session, action, actionInput);
  }
  return await run(session, name, input);
}

async function answered(work: Promise<Reply>): Promise<Reply> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof ConvexError) return problem(String(error.data));
    if (error instanceof z.ZodError) return problem(`The input does not fit: ${z.prettifyError(error)}`);
    console.error(error);
    return problem('Something went wrong here. If this was a change, look in the tool before you try again.');
  }
}

function serverFor(session: Session) {
  const mcp = new McpServer(
    { name: 'knowledge-library', title: session.company, version: '1.0.0' },
    { capabilities: { tools: {} }, instructions: instructions(session) },
  );
  mcp.server.setRequestHandler('tools/list', async () => ({ tools: await listTools(session) }));
  mcp.server.setRequestHandler('tools/call', ({ params }) =>
    answered(callTool(session, params.name, params.arguments)),
  );
  return mcp;
}

async function serve(session: Session, request: Request) {
  if (await isLegacyRequest(request)) {
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await serverFor(session).connect(transport);
    return await transport.handleRequest(request);
  }
  return await createMcpHandler(() => serverFor(session), { legacy: 'reject', maxSubscriptions: 0 }).fetch(request);
}

export const handle = httpAction(async (ctx, request) => {
  const caller = await identify(ctx, request);
  if (caller instanceof Response) return caller;
  const person = await ctx.runQuery(internal.mcpData.caller, { personId: caller.personId });
  if (!person) return Response.json({ error: 'Your access is paused. Ask an admin.' }, { status: 403 });
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
  const message: unknown = await request
    .clone()
    .json()
    .catch(() => null);
  if (Array.isArray(message)) return Response.json({ error: 'Send one message at a time.' }, { status: 400 });
  const limit = await limits.limit(ctx, 'agentRequests', { key: caller.personId });
  if (!limit.ok) {
    const seconds = Math.ceil(limit.retryAfter / 1000);
    return Response.json(
      { error: 'Too many requests. Slow down.' },
      { status: 429, headers: { 'Retry-After': String(seconds) } },
    );
  }
  return await serve({ ctx, ...caller, person: person.name, company: person.company }, request);
});
