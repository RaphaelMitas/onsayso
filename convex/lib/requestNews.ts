import type { Doc } from '../_generated/dataModel';
import type { QueryCtx } from '../_generated/server';
import type { Progress } from '../mcpData';
import { covers } from './access';
import { levelWords } from './describe';
import { gapsIn, gapWords } from './input';
import type { Agent } from './gateway';
import { isPassOf, LOOK_UP_MS, passFrom } from './passes';
import { nameOf } from './present';
import { awaitsAnswer, keptAttempt, passOf } from './requestFacts';
import { marked } from './tableWords';
import { agentName } from './toolNames';
import { deciderOf } from './viewer';
import { actionsOf } from '../tools';

type Asked = { request: Doc<'requests'>; tool: Doc<'tools'> };

const asSentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

export async function goOnWords(ctx: QueryCtx, { request, tool: asked }: Asked) {
  const tool = marked(asked);
  const { openedOnce, openedLevel } = request;
  const attempt = await keptAttempt(ctx, request);
  if (openedOnce)
    return `Please send exactly this again, it is allowed once: ${asSentence(attempt?.label ?? tool.name)}`;
  const purpose = asSentence(attempt?.label ?? request.reason);
  if (covers(openedLevel ?? request.level, request.level)) return `${tool.name} is open now. Please finish: ${purpose}`;
  return `${tool.name} is open now, but only to look things up. See how far you get with: ${purpose}`;
}

export async function whoDecides(ctx: QueryCtx, asked: Asked) {
  const decider = await deciderOf(ctx, asked);
  if (!decider) return 'An admin';
  const { person, standsInFor } = decider;
  return standsInFor ? `${person.name}, who decides for ${standsInFor.name},` : person.name;
}

const told = (ok: boolean, text: string): Progress => ({ type: 'decided', ok, text });

async function onceNews(ctx: QueryCtx, { request, tool }: Asked, by: string, agent?: Agent): Promise<Progress> {
  const state = await passOf(ctx, request);
  const pass = await passFrom(ctx, request._id);
  const action = pass && (await ctx.db.get('actions', pass.actionId));
  if (state === 'gone' || !action) {
    return told(false, `${by} allowed this once, but it was taken back before it was used.`);
  }
  if (agent && !(await isPassOf(ctx, pass, agent))) {
    return told(false, `${by} allowed this once, but for another AI app. Ask with request_access if you need it.`);
  }
  if (state === 'used') return told(true, `${by} allowed this once, and it was used. Nothing else is open.`);
  const gaps = gapsIn(action.inputSchema, pass.input);
  const lookUps = (await actionsOf(ctx, tool._id)).filter(
    ({ level, enabled, inputSchema }) =>
      action.level === 'change' && level === 'look' && enabled && gapsIn(inputSchema, pass.input).length === 0,
  );
  const names = lookUps.map((each) => agentName(tool, each)).join(' or ');
  const send = `call run_action with action "${agentName(tool, action)}" and exactly this input: ${pass.input}`;
  const steps =
    gaps.length === 0
      ? `Now ${send}.${names ? ` You may look the same thing up too, with ${names}, until ${LOOK_UP_MS / 60_000} minutes after it was used.` : ''}`
      : [
          `Still missing: ${gapWords(gaps)}. You may look that up with what you already sent${names ? `, for example with ${names}` : ''}. If you can't find it, ask the person.`,
          `Then ${send}, plus what was missing.`,
        ].join(' ');
  return told(true, `${by} allowed exactly this, once: ${pass.label}. ${steps} Nothing else was opened.`);
}

export async function requestNews(ctx: QueryCtx, request: Doc<'requests'>, agent?: Agent): Promise<Progress | null> {
  const asked = await ctx.db.get('tools', request.toolId);
  if (!asked) return told(false, 'This tool no longer exists.');
  const tool = marked(asked);
  const by = (await nameOf(ctx, request.decidedBy)) ?? 'Someone';
  if (request.status === 'withdrawn') return told(false, request.note ?? 'The request was withdrawn.');
  if (request.status === 'declined') {
    const note = request.note ? ` ${by} wrote: "${request.note}"` : '';
    return told(false, `${by} declined the request for ${tool.name}.${note}`);
  }
  if (request.status === 'approved')
    return request.openedOnce ? await onceNews(ctx, { request, tool }, by, agent) : null;
  const { question } = request;
  if (question && awaitsAnswer(request)) {
    const person = await nameOf(ctx, request.personId);
    return told(
      true,
      `Not decided yet. ${await nameOf(ctx, question.by)} asks first: "${question.text}" Ask ${person} if you do not know. Then call request_access again with tool "${tool.slug}", level "${request.level}" and a reason that answers this. That counts as the answer.`,
    );
  }
  return {
    type: 'waiting',
    text: `${await whoDecides(ctx, { request, tool })} has not decided about ${tool.name} yet.`,
  };
}

export type AskOutcome = 'new' | 'more' | 'less' | 'attempt' | 'reason' | 'answer' | 'same';

export async function askedWords(ctx: QueryCtx, asked: Asked & { person: Doc<'people'> }, outcome: AskOutcome) {
  const { request, person } = asked;
  const tool = marked(asked.tool);
  const decider = await whoDecides(ctx, asked);
  const words = {
    new: request.attempt
      ? `Asked ${decider} about ${tool.name}: ${asSentence(request.attempt.label)}`
      : `Asked ${decider} to open ${tool.name}: ${levelWords[request.level]}.`,
    more: `There was already a request for ${tool.name}. It now also asks to ${levelWords[request.level]}, and ${decider} was told.`,
    less: `There was already a request for ${tool.name}. It now asks only to ${levelWords[request.level]}, and ${decider} was told.`,
    attempt: `There was already a request for ${tool.name}. It now asks for exactly this: ${request.attempt?.label ?? tool.name}. ${decider} was told.`,
    reason: `There was already a request for ${tool.name}. Your new reason was added to it, and ${decider} can read both.`,
    answer: `Your answer was sent to ${decider}. The request for ${tool.name} goes on.`,
    same: `${decider} already has this request from ${person.name} and has not decided yet. Nothing new was sent.`,
  } satisfies Record<AskOutcome, string>;
  return words[outcome];
}
