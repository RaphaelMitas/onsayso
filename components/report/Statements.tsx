'use client';

import { useMutation } from 'convex/react';
import type { FunctionArgs, FunctionReturnType } from 'convex/server';
import Link from 'next/link';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { peopleWords, plural } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { asSentence, fullDate } from '@/lib/words';
import { decisionWords } from '../overview/decisionWords';
import { Button } from '../ui/Button';
import { TextField } from '../ui/Fields';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';

type Report = NonNullable<FunctionReturnType<typeof api.report.quarter>>;
type About = FunctionArgs<typeof api.report.saveStatement>['about'];
type Pilot = NonNullable<Report['lastPilot']>;

function PilotWords({ pilot: { id, people, days, endedAt, decision, words } }: { pilot: Pilot }) {
  return (
    <p>
      A pilot with {peopleWords(people)} ended on {fullDate(endedAt)} after {plural(days, 'day', 'days')}:{' '}
      <span className="font-medium">{decisionWords[decision].toLowerCase()}</span>. “{words}”
      {id && (
        <>
          {' '}
          <Link href={`/overview/pilot/${id}`} className="font-medium underline underline-offset-3 print:hidden">
            See the pilot
          </Link>
        </>
      )}
    </p>
  );
}

export function InOurWords({ report }: { report: Report }) {
  const { companyName, monthlyCost, workStopped, pilot, lastPilot } = report;
  if (!monthlyCost && !workStopped && !pilot && !lastPilot) return null;
  return (
    <Section title={`What ${companyName} says, not counted here`}>
      <div className="grid max-w-prose print:max-w-none gap-1.5 print:gap-0.5">
        {monthlyCost && <p>What it costs us a month: {asSentence(monthlyCost)}</p>}
        {workStopped && <p>What people stopped doing by hand: {asSentence(workStopped)}</p>}
        {pilot && (
          <p>
            A pilot with {peopleWords(pilot.people)} is running, day {pilot.days} of 30.
          </p>
        )}
        {lastPilot && <PilotWords pilot={lastPilot} />}
      </div>
    </Section>
  );
}

const questions: { about: About; label: string; placeholder: string }[] = [
  {
    about: 'requestTimeBefore',
    label: 'How long did a request take before?',
    placeholder: 'about 3 days, with a ticket to IT',
  },
  { about: 'monthlyCost', label: 'What does it cost you a month?', placeholder: 'about €90 and four hours of work' },
  {
    about: 'workStopped',
    label: 'What did people stop doing by hand?',
    placeholder: 'copying ride numbers from one window to the other',
  },
];

export function Statements({ saved }: { saved: Pick<Report, 'before' | 'monthlyCost' | 'workStopped'> }) {
  const now = {
    requestTimeBefore: saved.before,
    monthlyCost: saved.monthlyCost,
    workStopped: saved.workStopped,
  };
  return (
    <div className="print:hidden">
      <Section title="In your own words" note="The page shows this as your statement. All of it is optional.">
        <div className="grid max-w-lg gap-4">
          {questions.map((question) => (
            <Statement key={question.about} {...question} saved={now[question.about] ?? ''} />
          ))}
        </div>
      </Section>
    </div>
  );
}

function Statement({ about, saved, ...field }: (typeof questions)[number] & { saved: string }) {
  const save = useMutation(api.report.saveStatement);
  const { run, pending, problem } = useRun();
  const [text, setText] = useState(saved);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await save({ about, text });
      notify('Saved');
    });
  };
  return (
    <form onSubmit={submit} className="flex items-end gap-2">
      <div className="min-w-0 flex-1">
        <TextField {...field} value={text} onValueChange={setText} maxLength={120} />
        <Problem>{problem}</Problem>
      </div>
      <Button
        type="submit"
        pending={pending}
        disabled={text.trim() === saved}
        aria-label={`Save: ${field.label}`}
        className="min-h-9"
      >
        Save
      </Button>
    </form>
  );
}
