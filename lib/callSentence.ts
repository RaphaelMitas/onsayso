import type { Doc } from '@/convex/_generated/dataModel';
import { SCRIPTED_AGENT } from '@/convex/lib/scriptedAgent';
import { agentName, lowerFirst } from './words';

const past = new Map([
  ['add', 'added'],
  ['approve', 'approved'],
  ['archive', 'archived'],
  ['assign', 'assigned'],
  ['book', 'booked'],
  ['cancel', 'cancelled'],
  ['change', 'changed'],
  ['check', 'checked'],
  ['close', 'closed'],
  ['create', 'created'],
  ['delete', 'deleted'],
  ['edit', 'edited'],
  ['fetch', 'fetched'],
  ['find', 'found'],
  ['get', 'got'],
  ['invite', 'invited'],
  ['issue', 'issued'],
  ['list', 'listed'],
  ['look', 'looked'],
  ['make', 'made'],
  ['move', 'moved'],
  ['open', 'opened'],
  ['read', 'read'],
  ['refund', 'refunded'],
  ['remove', 'removed'],
  ['rename', 'renamed'],
  ['reply', 'replied'],
  ['restart', 'restarted'],
  ['run', 'ran'],
  ['search', 'searched'],
  ['see', 'looked at'],
  ['send', 'sent'],
  ['set', 'set'],
  ['share', 'shared'],
  ['start', 'started'],
  ['stop', 'stopped'],
  ['update', 'updated'],
  ['upload', 'uploaded'],
  ['view', 'viewed'],
  ['write', 'wrote'],
]);

const OPENED = 'Opened in the browser';

const attempts = {
  waiting: 'wants to',
  running: 'wants to',
  failed: 'tried to',
  unknown: 'tried to',
  stopped: 'wanted to',
  refused: 'wanted to',
  expired: 'wanted to',
} satisfies Record<Exclude<Doc<'calls'>['status'], 'done'>, string>;

type Call = Pick<Doc<'calls'>, 'status' | 'door' | 'agent'> & {
  agentVerified?: boolean;
  tool: string;
  action: string;
};

const nameIn = ({ agent, agentVerified = true }: Call) => agentName(agent, agentVerified || agent === SCRIPTED_AGENT);

export const isVisit = ({ door, action }: Pick<Call, 'door' | 'action'>) => door === 'browser' && action === OPENED;

export function callSentence(call: Call, person: string) {
  const { status, door, tool, action } = call;
  if (isVisit(call)) return `${person} opened ${tool} in the browser`;
  const [verb, ...rest] = lowerFirst(action).split(' ');
  const pastVerb = past.get(verb);
  const did = pastVerb ? [pastVerb, ...rest].join(' ') : `used “${action}”`;
  const toDo = pastVerb ? lowerFirst(action) : `use “${action}”`;
  const what = `${status === 'done' ? did : `${attempts[status]} ${toDo}`} in ${tool}`;
  return door === 'browser' ? `${person} ${what}, in the browser` : `${nameIn(call)} ${what}`;
}

export function callTitle(call: Call & { label: string | null }, person: string) {
  if (!call.label) return callSentence(call, person);
  return `${call.door === 'browser' ? person : nameIn(call)}: ${call.label}`;
}
