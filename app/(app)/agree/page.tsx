'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useViewer } from '@/components/shell/viewer';
import { Button } from '@/components/ui/Button';
import { PersonMark } from '@/components/ui/marks';
import { Problem } from '@/components/ui/Message';
import { notify } from '@/components/ui/Notice';
import { Missing, Page, PageLoading } from '@/components/ui/Page';
import { Empty } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { dayRange, momentWords } from '@/lib/words';

type Ask = NonNullable<FunctionReturnType<typeof api.agreements.waiting>>[number];

export default function AgreePage() {
  const { company } = useViewer();
  const asks = useQuery(api.agreements.waiting);
  if (asks === undefined) return <PageLoading title="Your agreement" />;
  if (!asks) return <Missing title="Nothing for you here">Only the person named in the settings decides here.</Missing>;
  return (
    <Page
      title="Your agreement"
      intro={`Nobody at ${company.name} can look into what a person did without your yes. You see who asks and why, not the record itself.`}
    >
      {asks.length === 0 ? (
        <Empty>Nobody is waiting for you.</Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {asks.map((each) => (
            <AskRow key={each.ask.kind === 'end' ? 'end' : each.ask.id} each={each} />
          ))}
        </ul>
      )}
    </Page>
  );
}

function AskRow({ each: { ask, at, by, wish, reason, search } }: { each: Ask }) {
  const answer = useMutation(api.agreements.answer);
  const { run, pending, problem } = useRun();
  const now = useNow();
  const say = (agree: boolean) =>
    void run(async () => {
      await answer({ ask, agree });
      notify(agree ? 'You agreed' : 'You did not agree');
    });
  return (
    <li className="flex gap-3 py-4">
      <PersonMark name={by ?? '?'} />
      <div className="grid min-w-0 flex-1 gap-1">
        <h2 className="font-semibold">
          {by} wants to {wish}
        </h2>
        {reason && <p>“{reason}”</p>}
        <p className="text-soft">
          {search && `Looks for “${search.words}”, ${dayRange(search.from, search.to - 1)}. `}
          Asked {momentWords(at, now)}.
        </p>
        <Problem>{problem}</Problem>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button look="primary" pending={pending} onClick={() => say(true)}>
            Agree
          </Button>
          <Button pending={pending} onClick={() => say(false)}>
            Don’t agree
          </Button>
        </div>
      </div>
    </li>
  );
}
