'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useId, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Facts } from '@/components/ui/Facts';
import { ToolMark } from '@/components/ui/marks';
import { Problem } from '@/components/ui/Message';
import { Missing, Page, PageLoading } from '@/components/ui/Page';
import { Status } from '@/components/ui/Status';
import { api } from '@/convex/_generated/api';
import { SCRIPTED_AGENT } from '@/convex/lib/scriptedAgent';
import { callSentence } from '@/lib/callSentence';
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
  unknown: ({ problem, tool }: Check) => ({
    tone: 'wait' as const,
    word: 'Not clear if it worked',
    text: problem ?? `Look in ${tool.name} before you try again.`,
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

function withCurrency({ facts, confirmLabel }: Check) {
  const price = /[€$£]\d[\d.,]*/.exec(confirmLabel)?.[0];
  const matches = facts.filter(({ value }) => value === price?.slice(1));
  return facts.map((fact) => (price && matches.length === 1 && matches[0] === fact ? { ...fact, value: price } : fact));
}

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
      title={callSentence({ ...check, door: 'agent', tool: check.tool.name, action: check.title }, 'You')}
      focusTitle={decidedHere && !isWaiting}
      intro={
        <span role="status">
          <Status tone={answer.tone}>{answer.word}</Status>
        </span>
      }
    >
      {answer.text && <p className="-mt-3 max-w-prose text-base">{answer.text}</p>}
      <Facts facts={withCurrency(check)} />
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
  const hintId = useId();
  const answer = (go: boolean) =>
    void run(async () => {
      onDecided();
      await decide({ checkId: check.id, go, remember: go && remember });
    });
  return (
    <div className="grid gap-4">
      {check.canRemember && (
        <div>
          <label className="flex min-h-7 items-start gap-2.5 font-medium max-md:min-h-11">
            <input
              type="checkbox"
              aria-describedby={hintId}
              className="mt-0.5 size-4.5 flex-none accent-accent"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
            />
            From now on, let my agents do this without asking: {check.title}
          </label>
          <p id={hintId} className="pl-7 text-soft">
            You can undo this on the{' '}
            <Link href={`/tools/${check.tool.slug}`} className="underline underline-offset-3 hover:text-ink">
              {check.tool.name}
            </Link>{' '}
            page.
          </p>
        </div>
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
        {!remember && 'This is for exactly what you see here, once. '}The check runs out at {clock(check.expiresAt)}.
      </p>
    </div>
  );
}
