'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ToolMark } from '@/components/ui/marks';
import { Problem } from '@/components/ui/Message';
import { Missing, Page, PageLoading } from '@/components/ui/Page';
import { Status } from '@/components/ui/Status';
import { api } from '@/convex/_generated/api';
import { SCRIPTED_AGENT } from '@/convex/lib/scriptedAgent';
import { useRun } from '@/lib/useRun';
import { clock } from '@/lib/words';

type Check = NonNullable<FunctionReturnType<typeof api.checks.get>>;

const answers = {
  waiting: () => ({ tone: 'wait' as const, word: 'Waiting for you', text: '' }),
  running: ({ tool }: Check) => ({
    tone: 'wait' as const,
    word: 'Working on it',
    text: `${tool.name} is doing it now.`,
  }),
  done: ({ agent }: Check) => ({ tone: 'ok' as const, word: 'Done', text: `It worked. ${agent} has the result.` }),
  failed: ({ problem }: Check) => ({
    tone: 'no' as const,
    word: 'Did not work',
    text: problem ?? 'The tool reported a problem.',
  }),
  stopped: ({ agent }: Check) => ({
    tone: 'off' as const,
    word: 'Stopped',
    text: `Nothing happened. ${agent} knows that you said no.`,
  }),
  expired: ({ agent }: Check) => ({
    tone: 'off' as const,
    word: 'Ran out',
    text: `This check ran out. Nothing happened. Ask ${agent} to try again.`,
  }),
};

export default function CheckPage() {
  const { id } = useParams<{ id: string }>();
  const check = useQuery(api.checks.get, { checkId: id });
  const [decidedHere, setDecidedHere] = useState(false);

  if (check === undefined) return <PageLoading title="Check" />;
  if (check === null) {
    return (
      <Missing title="This check isn’t here">
        Checks can only be opened by the person they belong to, and they disappear after a while.
      </Missing>
    );
  }
  const answer = answers[check.status](check);
  const isWaiting = check.status === 'waiting';
  return (
    <Page
      back={{ href: '/', label: 'Tools' }}
      mark={<ToolMark slug={check.tool.slug} name={check.tool.name} size="large" />}
      title={check.title}
      focusTitle={decidedHere && !isWaiting}
      intro={
        <span role="status">
          <Status tone={answer.tone}>{answer.word}</Status>
          <span aria-hidden="true"> · </span>
          {check.tool.name}
        </span>
      }
    >
      {answer.text && <p className="-mt-3 max-w-prose text-base">{answer.text}</p>}
      <dl className="divide-y divide-line border-y border-line text-base">
        {check.facts.map((fact) => (
          <div key={fact.label} className="grid grid-cols-[minmax(5rem,9rem)_1fr] gap-4 py-2.5">
            <dt className="text-soft">{fact.label}</dt>
            <dd className="font-medium whitespace-pre-wrap wrap-anywhere">{fact.value}</dd>
          </div>
        ))}
      </dl>
      {isWaiting ? (
        <DecideCheck check={check} onDecided={() => setDecidedHere(true)} />
      ) : (
        <div className="flex flex-wrap gap-2">
          {check.agent === SCRIPTED_AGENT && (
            <ButtonLink href="/watch" look="primary">
              Back to the agent
            </ButtonLink>
          )}
          <ButtonLink href="/activity">See your activity</ButtonLink>
        </div>
      )}
    </Page>
  );
}

function DecideCheck({ check, onDecided }: { check: Check; onDecided: () => void }) {
  const decide = useMutation(api.checks.decide);
  const { run, pending, problem } = useRun();
  const [remember, setRemember] = useState(false);
  const answer = (go: boolean) =>
    void run(async () => {
      onDecided();
      await decide({ checkId: check.id, go, remember: go && remember });
    });
  return (
    <div className="grid gap-4">
      {check.canRemember && (
        <label className="flex min-h-11 items-center gap-2.5">
          <input
            type="checkbox"
            className="size-4.5 accent-accent"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />
          Don’t ask again for this
        </label>
      )}
      <Problem>{problem}</Problem>
      <div className="flex flex-wrap gap-2 max-sm:grid">
        <Button look="primary" pending={pending} onClick={() => answer(true)}>
          {check.confirmLabel}
        </Button>
        <Button pending={pending} onClick={() => answer(false)}>
          Don’t
        </Button>
      </div>
      <p className="max-w-prose text-soft">
        This is for exactly what you see here, once. It runs out at {clock(check.expiresAt)}.
      </p>
    </div>
  );
}
