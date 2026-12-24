import type { Doc } from '@/convex/_generated/dataModel';
import { lowerFirst } from './words';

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

type Call = Pick<Doc<'calls'>, 'status' | 'door' | 'agent'> & { tool: string; action: string };

export function callSentence({ status, door, agent, tool, action }: Call, who: string) {
  if (door === 'browser') return `${who} opened ${tool} in the browser`;
  const [verb, ...rest] = lowerFirst(action).split(' ');
  const done = past.get(verb);
  if (!done) return `${agent} used “${action}” in ${tool}`;
  if (status === 'done') return `${agent} ${[done, ...rest].join(' ')} in ${tool}`;
  const attempt = status === 'failed' || status === 'unknown' ? 'tried to' : 'wanted to';
  return `${agent} ${attempt} ${lowerFirst(action)} in ${tool}`;
}
