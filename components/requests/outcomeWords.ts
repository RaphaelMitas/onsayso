import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { doingWords, firstName } from '@/lib/words';
import type { InboxRequest } from './RequestRow';
import type { Tone } from '../ui/Status';

export type Outcome = FunctionReturnType<typeof api.requests.mine>[number];

export function askedTitle({ isMine, person, titles, level, tool }: InboxRequest, nameWords = (name: string) => name) {
  const what = `${doingWords(titles, level)} in ${tool.name}`;
  return isMine ? `You asked to ${what}` : `${nameWords(person)} wants to ${what}`;
}

export function deciderWords({ decidedBy, decidedFor }: Pick<Outcome, 'decidedBy' | 'decidedFor'>, me?: string) {
  if (decidedBy === me) return 'You';
  const by = firstName(decidedBy ?? 'Someone');
  return decidedFor ? `${by} for ${firstName(decidedFor)}` : by;
}

type Ended = Pick<Outcome, 'decidedBy' | 'decidedFor' | 'takenBack'>;

export function endOf({ takenBack, ...decided }: Ended, decidedAt: number, me?: string) {
  return takenBack
    ? { by: deciderWords({ decidedBy: takenBack.by, decidedFor: null }, me), at: takenBack.at }
    : { by: deciderWords(decided, me), at: decidedAt };
}

export function stateOf({ status, once, takenBack }: Pick<Outcome, 'status' | 'once' | 'takenBack'>): {
  tone: Tone;
  word: string;
  ending?: string;
} {
  if (once === 'ready') return { tone: 'ok', word: 'Allowed once', ending: 'not used yet' };
  if (once === 'used') return { tone: 'ok', word: 'Allowed once', ending: 'used' };
  if (once === 'gone')
    return {
      tone: 'off',
      word: takenBack ? 'Taken back' : 'Allowed once',
      ending: takenBack ? undefined : 'ended unused',
    };
  return {
    approved: { tone: 'ok' as const, word: 'Opened' },
    declined: { tone: 'no' as const, word: 'Declined' },
    withdrawn: { tone: 'off' as const, word: 'Withdrawn' },
    waiting: { tone: 'wait' as const, word: 'Waiting' },
  }[status];
}
