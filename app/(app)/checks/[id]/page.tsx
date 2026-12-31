'use client';

import { useMutation, useQuery } from 'convex/react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useId, useState } from 'react';
import type { Check } from '@/components/checks/answers';
import { answerTo, pictures } from '@/components/checks/answers';
import { CheckDetails } from '@/components/checks/CheckDetails';
import { PageTitle, useWaitingCount } from '@/components/checks/Waiting';
import { useViewer } from '@/components/shell/viewer';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Chain } from '@/components/ui/Chain';
import { Checkbox } from '@/components/ui/Choices';
import { Problem } from '@/components/ui/Message';
import { Missing, PageLoading } from '@/components/ui/Page';
import { Status } from '@/components/ui/Status';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { SCRIPTED_AGENT } from '@/convex/lib/scriptedAgent';
import { focusOnMount } from '@/lib/focusOnMount';
import { useRun } from '@/lib/useRun';
import { clock, lowerFirst } from '@/lib/words';

export default function CheckPage() {
  const { id } = useParams<{ id: string }>();
  const check = useQuery(api.checks.get, { checkId: id });
  const [decidedHere, setDecidedHere] = useState(false);

  if (check === undefined) return <PageLoading />;
  if (check === null) {
    return (
      <Missing title="This check isn’t here">
        Checks can only be opened by the person they belong to, and they disappear after a while.
      </Missing>
    );
  }
  const isWaiting = check.status === 'waiting';
  return (
    <div className="mx-auto max-w-lg px-4 pt-4 pb-16 md:pt-12">
      <PageTitle title={check.confirmLabel} />
      <section className="grid gap-4 rounded-2xl border border-edge bg-raised px-4 py-4 sm:gap-6 sm:px-8 sm:py-8">
        <CheckChain check={check} />
        <div className="text-center">
          <h1
            key={isWaiting ? 'asked' : 'answered'}
            tabIndex={-1}
            ref={decidedHere && !isWaiting ? focusOnMount : undefined}
            className="text-[22px] leading-7 font-semibold sm:text-2xl sm:leading-8 tracking-tight wrap-anywhere"
          >
            {check.confirmLabel}
          </h1>
          <Answered check={check} />
        </div>
        <CheckDetails check={check} />
        {isWaiting ? <DecideCheck check={check} onDecided={() => setDecidedHere(true)} /> : <Next check={check} />}
      </section>
    </div>
  );
}

function CheckChain({ check }: { check: Check }) {
  const { me } = useViewer();
  const isWaiting = check.status === 'waiting';
  return (
    <Chain
      person={me.name}
      viewer={me.name}
      agent={check.agent}
      tool={check.tool}
      state={pictures[check.status]}
      note={isWaiting ? undefined : answerTo(check).word}
    />
  );
}

function Answered({ check }: { check: Check }) {
  const { tone, word, text } = answerTo(check);
  if (check.status === 'waiting') {
    return <p className="mt-1 text-soft">{check.agent} wants to do this. It has not happened yet.</p>;
  }
  return (
    <div role="status" className="mt-2 grid gap-1 text-base">
      <Status tone={tone}>{word}</Status>
      <p>{text}</p>
    </div>
  );
}

function Next({ check }: { check: Check }) {
  const waiting = useWaitingCount();
  return (
    <div className="flex flex-wrap justify-center gap-2 max-sm:grid">
      {waiting > 0 && (
        <ButtonLink href="/checks" look="primary">
          {plural(waiting, 'more needs', 'more need')} your OK
        </ButtonLink>
      )}
      {check.tool.isTable && (
        <ButtonLink href={`/tools/${check.tool.slug}`} look={waiting > 0 ? 'secondary' : 'primary'}>
          See it in {check.tool.name}
        </ButtonLink>
      )}
      {check.agent === SCRIPTED_AGENT && !check.tool.isTable && (
        <ButtonLink href="/watch" look={waiting > 0 ? 'secondary' : 'primary'}>
          Back to the story
        </ButtonLink>
      )}
      <ButtonLink href="/activity">See your activity</ButtonLink>
    </div>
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
            <Checkbox checked={remember} onChange={setRemember} describedBy={hintId} />
            From now on, {check.agent} may do this without asking
          </label>
          <p id={hintId} className="pl-7 text-soft">
            Only “{lowerFirst(check.title)}”. Undo it any time in{' '}
            <Link href={`/tools/${check.tool.slug}`} className="underline underline-offset-3 hover:text-ink">
              {check.tool.name}
            </Link>
            .
          </p>
        </div>
      )}
      <Problem>{problem}</Problem>
      <div className="grid gap-2">
        <Button look="primary" className="min-h-12 text-base" pending={pending} onClick={() => answer(true)}>
          Yes, {lowerFirst(check.yesLabel)}
        </Button>
        <Button pending={pending} onClick={() => answer(false)}>
          Don’t
        </Button>
      </div>
      <p className="text-center text-soft">
        {!remember && 'Your yes is for exactly this, once. '}It runs out at {clock(check.expiresAt)}.
      </p>
    </div>
  );
}
