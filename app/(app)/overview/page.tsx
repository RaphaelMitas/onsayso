'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { ChangedThisWeek } from '@/components/overview/ChangedThisWeek';
import { NeedsYou } from '@/components/overview/NeedsYou';
import { Pilot } from '@/components/overview/Pilot';
import { useViewer } from '@/components/shell/viewer';
import { ButtonLink } from '@/components/ui/Button';
import { Numbers } from '@/components/ui/Numbers';
import { Missing, Page, PageLoading, Section } from '@/components/ui/Page';
import { usesWords } from '@/components/usage/UsageBars';
import { monthName, reachedWords, waitWords } from '@/components/usage/words';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';

export default function OverviewPage() {
  const { me } = useViewer();
  const [now] = useState(Date.now);
  const week = useQuery(api.overview.week, me.isAdmin ? { now } : 'skip');
  if (!me.isAdmin) {
    return (
      <Missing title="Only admins can open this page">Your own tools and requests are on your start page.</Missing>
    );
  }
  if (!week) return <PageLoading title="This week" />;
  const { needs, changed, numbers, month, minPeople, pilot } = week;
  const missing = `Hidden, because fewer than ${minPeople} people are behind it so far.`;
  return (
    <Page title="This week" intro="What needs you, what changed, and how it is going.">
      <Section title="Needs you">
        <NeedsYou needs={needs} />
      </Section>
      {pilot && <Pilot pilot={pilot} minPeople={minPeople} />}
      <Section title="Changed in the last seven days" aside={<ButtonLink href="/changes">See all changes</ButtonLink>}>
        <ChangedThisWeek changed={changed} />
      </Section>
      <Section
        title={`${monthName(month)} so far`}
        note="Numbers without names."
        aside={
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/usage">Usage</ButtonLink>
            <ButtonLink href="/report">Last three months</ButtonLink>
          </div>
        }
      >
        <Numbers
          label={`${monthName(month)} so far`}
          facts={[
            {
              label: 'People who used a tool through an AI app',
              value: numbers.people && reachedWords(numbers.people),
              missing,
            },
            { label: 'Uses of all tools', value: numbers.uses === null ? null : usesWords(numbers.uses), missing },
            {
              label: 'From asking to yes, for half of the requests',
              value: numbers.answered && waitWords(numbers.answered),
              note: numbers.answered && `Out of ${plural(numbers.answered.count, 'yes', 'yeses')}.`,
              missing,
            },
            {
              label: 'Changes a person confirmed before they happened',
              value: numbers.changes && String(numbers.changes.confirmed),
              note: numbers.changes && `${numbers.changes.stopped} were stopped by the person.`,
              missing,
            },
          ]}
        />
      </Section>
      {!pilot && (
        <Section title="Start small" note="Open up to three tools for one group for 30 days, then decide.">
          <ButtonLink href="/overview/pilot">Set up a pilot</ButtonLink>
        </Section>
      )}
    </Page>
  );
}
