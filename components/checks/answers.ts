import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import type { ChainState } from '../ui/Chain';
import type { Tone } from '../ui/Status';

export type Check = NonNullable<FunctionReturnType<typeof api.checks.get>>;

export const pictures = {
  waiting: 'confirm',
  running: 'open',
  done: 'done',
  failed: 'stopped',
  unknown: 'unsure',
  stopped: 'stopped',
  expired: 'stopped',
} satisfies Record<Check['status'], ChainState>;

type Answer = { tone: Tone; word: string; text: string };

const answers = {
  waiting: () => ({ tone: 'wait', word: 'Waiting for you', text: '' }),
  running: ({ tool }) => ({ tone: 'wait', word: 'Working on it', text: `${tool.name} is doing it now.` }),
  done: ({ agent }) => ({ tone: 'ok', word: 'Done', text: `It worked. ${agent} has the result.` }),
  failed: ({ problem }) => ({ tone: 'no', word: 'Did not work', text: problem ?? 'The tool reported a problem.' }),
  unknown: ({ problem, tool }) => ({
    tone: 'wait',
    word: 'Not clear if it worked',
    text: problem ?? `Look in ${tool.name} before you try again.`,
  }),
  stopped: ({ agent }) => ({
    tone: 'off',
    word: 'Stopped',
    text: `Nothing happened. ${agent} knows that you said no.`,
  }),
  expired: ({ agent }) => ({
    tone: 'off',
    word: 'Ran out',
    text: `This check ran out. Nothing happened. Ask ${agent} to try again.`,
  }),
} satisfies Record<Check['status'], (check: Check) => Answer>;

export const answerTo = (check: Check): Answer => answers[check.status](check);
