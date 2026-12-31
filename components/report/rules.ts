import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { joinWords } from '@/lib/words';

type Rules = NonNullable<FunctionReturnType<typeof api.report.quarter>>['canChange'];
export type Check = NonNullable<
  FunctionReturnType<typeof api.report.whatCanChange>
>['tools'][number]['actions'][number]['check'];

export const checkWords = {
  always: {
    title: 'Asks the person every time',
    detail: 'The owner set this. Nobody can switch it off for themselves.',
  },
  ask: { title: 'Asks the person first', detail: 'A person can switch this off for their own AI apps.' },
  limit: {
    title: 'The owner decides each time',
    detail: 'The owner set this. Only what is below a limit goes ahead.',
  },
  run: { title: 'Goes ahead without asking', detail: 'A person can ask to be asked, or forbid it for their AI apps.' },
  people: { title: 'Not for AI apps', detail: 'Only people can do this, in the browser.' },
} satisfies Record<Check, { title: string; detail: string }>;

export function rulesInShort({ tools, actions, run, ask, always, limit, people }: Rules) {
  if (actions === 0) return 'No open tool has an action that changes something.';
  const parts = [
    always > 0 && `${always} always ${always === 1 ? 'asks' : 'ask'} the person first`,
    ask > 0 && `${ask} ${ask === 1 ? 'asks' : 'ask'} first unless the person switched that off`,
    limit > 0 && `${limit} ${limit === 1 ? 'goes' : 'go'} ahead up to a limit of the owner`,
    run > 0 && `${run} ${run === 1 ? 'goes' : 'go'} ahead without asking`,
    people > 0 && `${people} ${people === 1 ? 'is' : 'are'} for people only`,
  ].filter((part) => part !== false);
  const what = `${plural(actions, 'action', 'actions')} in ${plural(tools, 'tool', 'tools')} can change something`;
  return `${what}: ${joinWords(parts)}.`;
}
