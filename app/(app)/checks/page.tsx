'use client';

import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import type { Check } from '@/components/checks/answers';
import { answerTo } from '@/components/checks/answers';
import { CheckDetails } from '@/components/checks/CheckDetails';
import { TellMe } from '@/components/devices/TellMe';
import { Button } from '@/components/ui/Button';
import { ToolMark } from '@/components/ui/marks';
import { Hint, Problem } from '@/components/ui/Message';
import { Page, PageLoading } from '@/components/ui/Page';
import { Empty } from '@/components/ui/Rows';
import { Status } from '@/components/ui/Status';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { focusOnMount } from '@/lib/focusOnMount';
import { useRun } from '@/lib/useRun';

const TITLE = 'For your OK';

export default function ChecksPage() {
  const waiting = useQuery(api.checks.waiting);
  const [shown, setShown] = useState<Check[]>([]);
  if (!waiting) return <PageLoading title={TITLE} />;

  const isKnown = ({ id }: Check) => shown.some((check) => check.id === id);
  const fresh = waiting.filter((check) => !isKnown(check)).reverse();
  const showFresh = () => setShown([...shown, ...fresh]);
  if (shown.length === 0 && fresh.length > 0) showFresh();

  return (
    <Page title={TITLE} intro="Changes your AI apps want to make for you. Nothing happens before you say yes.">
      {shown.length === 0 && (
        <Empty>Nothing needs your OK right now. When an AI app wants to change something for you, it waits here.</Empty>
      )}
      {shown.length > 0 && (
        <ul className="grid gap-4" aria-label={TITLE}>
          {shown.map((check) => (
            <CheckRow key={check.id} known={check} />
          ))}
        </ul>
      )}
      <YesToAll key={shown.length} checks={waiting.filter(isKnown)} />
      <TellMe>Get a message when an AI app needs your OK.</TellMe>
      {fresh.length > 0 && shown.length > 0 && (
        <Hint>
          <div className="flex flex-wrap items-center justify-between gap-3" role="status">
            {plural(fresh.length, 'more change', 'more changes')} came in while you were here.
            <Button onClick={showFresh}>Show {fresh.length === 1 ? 'it' : 'them'}</Button>
          </div>
        </Hint>
      )}
    </Page>
  );
}

function CheckRow({ known }: { known: Check }) {
  const check = useQuery(api.checks.get, { checkId: known.id }) ?? known;
  const decide = useMutation(api.checks.decide);
  const { run, pending, problem } = useRun();
  const [decidedHere, setDecidedHere] = useState(false);
  const answer = (go: boolean) =>
    void run(async () => {
      setDecidedHere(true);
      await decide({ checkId: check.id, go, remember: false });
    });
  const { tone, word, text } = answerTo(check);
  return (
    <li className="grid gap-4 rounded-xl border border-edge bg-raised p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <ToolMark slug={check.tool.slug} name={check.tool.name} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg leading-6 font-semibold wrap-anywhere">{check.confirmLabel}</h2>
          <p className="text-soft">
            {check.agent} in {check.tool.name}
          </p>
        </div>
      </div>
      <CheckDetails check={check} />
      <Problem>{problem}</Problem>
      {check.status === 'waiting' ? (
        <div className="flex gap-2 max-sm:grid max-sm:grid-cols-2">
          <Button
            look="primary"
            className="sm:min-w-28"
            pending={pending}
            aria-label={`Yes: ${check.confirmLabel}`}
            onClick={() => answer(true)}
          >
            Yes
          </Button>
          <Button pending={pending} aria-label={`Don’t: ${check.confirmLabel}`} onClick={() => answer(false)}>
            Don’t
          </Button>
        </div>
      ) : (
        <p role="status" tabIndex={-1} ref={decidedHere ? focusOnMount : undefined}>
          <Status tone={tone}>{word}</Status>. {text}
        </p>
      )}
    </li>
  );
}

function YesToAll({ checks }: { checks: Check[] }) {
  const decideAll = useMutation(api.checks.decideAll);
  const { run, pending, problem } = useRun();
  const [agreed, setAgreed] = useState(0);
  if (agreed > 0 && checks.length === 0) {
    return (
      <p tabIndex={-1} ref={focusOnMount} className="font-medium">
        You said yes to {agreed}. The results show up above.
      </p>
    );
  }
  if (checks.length < 2) return null;
  const sayYes = () =>
    void run(async () => {
      await decideAll({ checkIds: checks.map(({ id }) => id) });
      setAgreed(checks.length);
    });
  return (
    <div className="grid justify-items-start gap-2">
      <Button look="primary" pending={pending} onClick={sayYes}>
        Yes to all {checks.length}
      </Button>
      <p className="text-soft">Exactly what you see above, each of them once.</p>
      <Problem>{problem}</Problem>
    </div>
  );
}
