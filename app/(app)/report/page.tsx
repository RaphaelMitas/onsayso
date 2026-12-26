'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { BeforeYouSign } from '@/components/report/BeforeYouSign';
import { ChangeEndings } from '@/components/report/ChangeEndings';
import { MonthTrend } from '@/components/report/MonthTrend';
import { rulesInShort } from '@/components/report/rules';
import { TimeBefore } from '@/components/report/TimeBefore';
import { ButtonLink } from '@/components/ui/Button';
import { Numbers } from '@/components/ui/Numbers';
import { Missing, Page, PageLoading, Section } from '@/components/ui/Page';
import { PrintButton } from '@/components/ui/PrintButton';
import { currentMonth } from '@/components/usage/MonthPicker';
import { monthName, reachedWords, shareWords, waitWords } from '@/components/usage/words';
import { api } from '@/convex/_generated/api';
import { monthWords } from '@/lib/words';

const title = 'The last three months';
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export default function ReportPage() {
  const [latest] = useState(currentMonth);
  const [today] = useState(() => day.format(new Date()));
  const report = useQuery(api.report.quarter, { latest });
  if (report === undefined) return <PageLoading title={title} />;
  if (!report) {
    return (
      <Missing title="You can’t open this page">
        It shows numbers for the whole company. An admin decides in the settings who can see them.
      </Missing>
    );
  }
  const { months, people, tools, answered, changes, since, before, minPeople } = report;
  const first = months[0].month;
  const hidden = `Hidden, because fewer than ${minPeople} people are behind it, or not counted yet.`;
  const owned =
    tools.withOwner === tools.open ? 'All have an active owner.' : `${tools.withOwner} have an active owner.`;
  return (
    <Page
      title={title}
      intro={
        <>
          {report.companyName}, 1 {monthWords(first)} to {today}. No names, no teams, no rankings.
          {since && since > first && ` Counting started in ${monthWords(since)}.`}
        </>
      }
      actions={<PrintButton />}
    >
      <div className="grid gap-8 print:gap-4 print:text-[12px]">
        <section className="rounded-lg border border-edge px-4 py-3">
          <h2 className="text-soft">What to do next, going by these numbers</h2>
          <p className="text-base font-semibold print:text-[13px]">{report.next}</p>
        </section>
        <Numbers
          label="The most important numbers"
          facts={[
            {
              label: 'People who used a tool through an AI app',
              value: people && reachedWords(people),
              note: people && `${shareWords(people)} of everyone with an account here, in ${monthName(people.month)}.`,
              missing: hidden,
            },
            { label: 'Open tools', value: String(tools.open), note: owned, missing: 'None yet.' },
            {
              label: 'From asking to yes, for half of the requests',
              value: answered && waitWords(answered),
              note: before
                ? `Before: ${before}. This is what ${report.companyName} says, not counted here.`
                : undefined,
              missing: hidden,
            },
            {
              label: 'Changes a person confirmed before they happened',
              value: changes && String(changes.confirmed),
              note: changes && `${changes.stopped + changes.expired} did not happen because there was no yes.`,
              missing: hidden,
            },
          ]}
        />
        <Section title="Month by month">
          <div className="grid gap-x-10 gap-y-4 sm:grid-cols-2 print:grid-cols-2">
            <MonthTrend
              title={people ? `People using an AI app here, of ${people.total}` : 'People using an AI app here'}
              total={people?.total}
              latest={latest}
              months={months.map((each) => ({ month: each.month, value: each.people?.count ?? null }))}
            />
            <MonthTrend
              title="Uses through AI apps"
              latest={latest}
              months={months.map((each) => ({ month: each.month, value: each.uses }))}
            />
          </div>
        </Section>
        <Section title="When an AI app wanted to change something">
          {changes ? <ChangeEndings changes={changes} /> : <p className="text-soft">{hidden}</p>}
        </Section>
        <Section
          title="What AI apps can change here"
          aside={
            <ButtonLink href="/report/what-can-change" className="print:hidden">
              See the list
            </ButtonLink>
          }
        >
          <p className="max-w-prose">{rulesInShort(report.canChange)}</p>
        </Section>
        <Section title="What is not counted">
          <ul className="grid max-w-prose list-disc gap-1 pl-4.5 text-soft marker:text-soft">
            <li>What people do on a tool’s own website, and AI apps connected to a tool directly.</li>
            <li>Whether the work was good, or how much time it saved. This app can’t know that.</li>
            <li>
              Anything with fewer than {minPeople} people behind it. If nearly everyone is counted, the page says “at
              least”, so the few others can’t be picked out.
            </li>
            <li>Requests that were declined or are still open, in the time to a yes.</li>
          </ul>
        </Section>
        {report.canEdit && <TimeBefore key={before} before={before} />}
        <BeforeYouSign>
          What it costs, who runs it, what happens when something is down, and how to leave:
        </BeforeYouSign>
      </div>
    </Page>
  );
}
