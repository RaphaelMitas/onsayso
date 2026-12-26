import type { InputRequiredResult, ServerContext, TextContent, Tool } from '@modelcontextprotocol/server';
import {
  CLIENT_CAPABILITIES_META_KEY,
  createMcpHandler,
  inputRequired,
  inputResponse,
  isInputRequiredResult,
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
import { waitForAnswer } from './lib/waitForAnswer';
import { callerKey } from './loops';
import { identify } from './mcpAuth';
import type { News, Progress } from './mcpData';

type Session = {
  ctx: ActionCtx;
  personId: Id<'people'>;
  person: string;
  company: string;
  agent: Agent;
  paused: string | null;
  news: News[];
};
type Reply = { content: TextContent[]; isError?: boolean };
type Answer = Reply | InputRequiredResult;
type Turn = ServerContext['mcpReq'];

const WAIT_MS = 25_000;
const PAGE = 'page';

const reply = (text: string): Reply => ({ content: [{ type: 'text', text }] });
const problem = (text: string): Reply => ({ ...reply(text), isError: true });

const findTools = z.object({
  words: z.string().default('').describe('What you want to do or the name of a tool. Leave empty for all tools.'),
});
const requestAccess = z.object({
  tool: z.string().describe('The short name of the tool from find_tools, for example "billing".'),
  level: z.enum(['look', 'change']).describe('"look" to look things up, "change" to also change things.'),
  reason: z.string().min(1).describe('What the person needs it for, in one plain sentence. The owner reads this.'),
  action: z
    .string()
    .describe(
      'The name of the action you need, from find_tools. With it the owner can allow just this once. Empty only if the person asked for the whole tool.',
    ),
  input: z
    .record(z.string(), z.unknown())
    .describe(
      'What you already know for that action, for example {"ride": "88213"}. Leave out what you do not know, never guess: a yes for once also lets you look up the rest.',
    ),
});
const lenientRequestAccess = requestAccess.partial({ action: true, input: true });
const waitFor = z.object({
  id: z.string().describe('The id from request_access or from an action that needs an OK.'),
});
const runAction = z.object({
  action: z.string().describe('The name of the action from find_tools.'),
  input: z.record(z.string(), z.unknown()).default({}).describe('The input of the action.'),
});

const builtIn: Tool[] = [
  {
    name: 'find_tools',
    title: 'Find tools',
    description:
      'Find tools of the company, open and locked, with what they can do, who decides about them, and for every action what happens when you use it for this person.',
    inputSchema: schemaOf(findTools),
    annotations: { readOnlyHint: true },
  },
  {
    name: 'request_access',
    title: 'Request access',
    description:
      'Ask the owner of a locked tool to open it for the person you work for. Ask for what the person wants done, with the action and the input you know: the owner can then allow just this once. Otherwise access stays open afterwards, so if the person did not ask for something that needs this tool, ask them first.',
    inputSchema: schemaOf(requestAccess),
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: 'wait_for',
    title: 'Wait for a decision',
    description:
      'Wait for the answer to a request, or for the OK and the result of an action. Before the first call, write the link to the person as a normal message, otherwise nobody knows that you wait. The first call returns at once and reminds you of that, later ones return after at most 25 seconds. A result can be read again for 15 minutes.',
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
    `If something is missing, call find_tools. A locked action can be requested with request_access, a true, short reason and what you know of the input. If ${person} did not ask for something that needs it, ask before you request it.`,
    `Some changes need an OK first. You then get a link and an id. ${person} only sees what you write, so always write the link in a message of your own before you call wait_for. The change runs once ${person} agrees, so never send the same action again.`,
    'Actions that change something take a short "why". Fill it in, it is shown next to the question.',
    'If an answer says it is not clear whether something went through, do not repeat it. Ask the person to look in the tool.',
  ].join('\n');
}

async function listTools({ ctx, personId, agent }: Session): Promise<Tool[]> {
  const actions = await ctx.runQuery(internal.mcpData.actions, { personId, agent });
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

const writeThenWait = (person: string, message: string, id: string) => [
  `${person} can't see tool calls or their answers, only the text you write. So do this now, in this order:`,
  `1. Write to ${person}, as normal text outside of any tool call: ${message}`,
  `2. Then call wait_for with id "${id}".`,
];

function askText(person: string, { id, label, message }: { id: string; label: string; message: string }) {
  return [
    `This needs an OK from ${person} and has not happened yet: ${label}`,
    ...writeThenWait(person, message, id),
    'It runs by itself after the OK. Do not send the action again.',
  ].join('\n');
}

function askWords(name: string, { slug, level }: { slug: string; level: 'look' | 'change' }) {
  const how = `To ask for it, call request_access with tool "${slug}", level "${level}", action "${name}", the same input and a reason. The owner can then allow just this once.`;
  return level === 'look'
    ? `${how} If you only look this up to change something in the same tool, ask for that change instead, with the input you know. One yes covers both.`
    : how;
}

const pageOpener = z.object({
  [CLIENT_CAPABILITIES_META_KEY]: z.object({ elicitation: z.object({ url: z.unknown().refine(Boolean) }) }),
});
const opensPages = ({ envelope }: Turn) => pageOpener.safeParse(envelope).success;

async function run(
  { ctx, personId, person, agent }: Session,
  { name, input, turn }: { name: string; input: unknown; turn: Turn },
): Promise<Answer> {
  const started = await ctx.runMutation(internal.calls.start, {
    personId,
    agent,
    name,
    input: JSON.stringify(input ?? {}),
  });
  if (started.type === 'refused') {
    const { locked } = started;
    return problem(locked ? `${started.problem} ${askWords(name, locked)}` : started.problem);
  }
  if (started.type === 'ask') {
    const { checkId, confirmLabel, message } = started;
    if (opensPages(turn)) {
      const url = appLink(`/checks/${checkId}`);
      const page = inputRequired.elicitUrl({ url, message: `${confirmLabel} needs your OK.` });
      return inputRequired({ inputRequests: { [PAGE]: page }, requestState: checkId });
    }
    return reply(askText(person, { id: checkId, label: confirmLabel, message }));
  }
  const outcome = await carryOut(ctx, started.run);
  return outcome.ok ? reply(outcome.text) : problem([outcome.problem, outcome.detail].filter(Boolean).join('\n'));
}

async function afterPage({ ctx, personId, person }: Session, id: string, turn: Turn) {
  const page = inputResponse(turn.inputResponses, PAGE);
  const wasOpened = page.kind === 'elicit' && page.action === 'accept';
  const look = () => ctx.runQuery(internal.mcpData.progress, { personId, id });
  const progress = await waitForAnswer(look, wasOpened ? WAIT_MS : 0);
  if (progress.type !== 'waiting') return answerWith(person, progress, id);
  const { label = '', message = '' } = progress;
  return reply(askText(person, { id, label, message }));
}

function answerWith(person: string, progress: Progress, id: string) {
  if (progress.type === 'missing') return problem(`There is nothing to wait for with the id "${id}".`);
  if (progress.type === 'waiting') {
    const reminder = progress.message
      ? ` If ${person} can't see the link in your text yet, write this now: ${progress.message}`
      : '';
    return reply(`Still waiting. ${progress.text}${reminder}\nThen call wait_for again, or go on and come back later.`);
  }
  return progress.ok ? reply(progress.text) : problem(progress.text);
}

async function wait({ ctx, personId, person }: Session, { id }: z.infer<typeof waitFor>) {
  const look = () => ctx.runQuery(internal.mcpData.progress, { personId, id });
  const first = await look();
  if (first.type === 'waiting' && first.message && first.isFirst) {
    await ctx.runMutation(internal.mcpData.awaited, { id });
    return reply(['Nobody has decided yet.', ...writeThenWait(person, first.message, id)].join('\n'));
  }
  const progress = await waitForAnswer(look, WAIT_MS);
  if (progress.type === 'decided' && progress.requestId) {
    await ctx.runMutation(internal.mcpData.told, { requestIds: [progress.requestId] });
  }
  return answerWith(person, progress, id);
}

async function perform(session: Session, name: string, input: unknown, turn: Turn): Promise<Answer> {
  const { ctx, personId, person, agent } = session;
  const asked = turn.requestState<string>();
  if (asked) return await afterPage(session, asked, turn);
  if (name === 'find_tools') {
    const found = await ctx.runQuery(internal.mcpData.find, { personId, agent, ...findTools.parse(input ?? {}) });
    return reply(JSON.stringify(found, null, 2));
  }
  if (name === 'request_access') {
    const { tool: slug, action, input: tried = {}, ...rest } = lenientRequestAccess.parse(input);
    const attempt = !action ? undefined : { name: action, input: JSON.stringify(tried) };
    const asked = await ctx.runMutation(internal.mcpData.ask, { personId, agent, slug, attempt, ...rest });
    return reply(
      [
        asked.said,
        ...(asked.missing
          ? [
              `Not known yet: ${asked.missing}. That is fine, the request was sent without it. If ${person} tells you, call request_access again with the full input.`,
            ]
          : []),
        ...writeThenWait(person, `${asked.said} The decision is made here: ${asked.link}`, asked.requestId),
      ].join('\n'),
    );
  }
  if (name === 'wait_for') return await wait(session, waitFor.parse(input));
  if (name === 'run_action') {
    const { action, input: actionInput } = runAction.parse(input);
    return await run(session, { name: action, input: actionInput, turn });
  }
  return await run(session, { name, input, turn });
}

const waitedFor = (name: string, input: unknown) =>
  name === 'wait_for' ? waitFor.safeParse(input).data?.id : undefined;

async function callTool(session: Session, name: string, input: unknown, turn: Turn): Promise<Answer> {
  const { ctx, paused, news } = session;
  if (paused) return problem(paused);
  const answer = await perform(session, name, input, turn);
  if (news.length === 0 || isInputRequiredResult(answer)) return answer;
  await ctx.runMutation(internal.mcpData.told, { requestIds: news.map(({ requestId }) => requestId) });
  const other = news.filter(({ requestId }) => requestId !== waitedFor(name, input));
  return { ...answer, content: [...answer.content, ...other.flatMap(({ text }) => reply(text).content)] };
}

async function answered(work: Promise<Answer>): Promise<Answer> {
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
  mcp.server.setRequestHandler('tools/call', ({ params }, { mcpReq }) =>
    answered(callTool(session, params.name, params.arguments, mcpReq)),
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

const toolCall = z.object({
  params: z.object({ name: z.string(), arguments: z.object({ action: z.string().optional() }).optional() }),
});

function actionIn(message: unknown) {
  const params = toolCall.safeParse(message).data?.params;
  return params?.arguments?.action ?? params?.name ?? '';
}

export const handle = httpAction(async (ctx, request) => {
  const caller = await identify(ctx, request);
  if (caller instanceof Response) return caller;
  const person = await ctx.runQuery(internal.mcpData.caller, caller);
  if (!person) return Response.json({ error: 'Your access is paused. Ask an admin.' }, { status: 403 });
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
  const message: unknown = await request
    .clone()
    .json()
    .catch(() => null);
  if (Array.isArray(message)) return Response.json({ error: 'Send one message at a time.' }, { status: 400 });
  const limit = person.paused
    ? null
    : await limits.limit(ctx, 'agentRequests', { key: callerKey(caller), reserve: true });
  if (limit?.retryAfter) {
    await ctx.runMutation(internal.loops.slowed, { ...caller, name: actionIn(message), isStuck: !limit.ok });
    const seconds = Math.ceil(limit.retryAfter / 1000);
    return Response.json(
      { error: 'Too many requests. Slow down.' },
      { status: 429, headers: { 'Retry-After': String(seconds) } },
    );
  }
  const { name, company, paused, news } = person;
  return await serve({ ctx, ...caller, person: name, company, paused, news }, request);
});
