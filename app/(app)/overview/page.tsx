'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { useWaitingCount } from '@/components/checks/Waiting';
import { ChangedThisWeek, WEEK_DAYS } from '@/components/overview/ChangedThisWeek';
import { NeedsYou } from '@/components/overview/NeedsYou';
import { FinishedPilots, Pilot } from '@/components/overview/Pilot';
import { changesFact } from '@/components/report/changesFact';
import { useViewer } from '@/components/shell/viewer';
import { isMissed } from '@/components/tools/isOnline';
import { ButtonLink } from '@/components/ui/Button';
import { Numbers } from '@/components/ui/Numbers';
import { Missing, Page, PageLoading, Section } from '@/components/ui/Page';
import { usesWords } from '@/components/usage/UsageBars';
import { monthName, reachedWords, waitWords } from '@/components/usage/words';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { lessonOf } from '@/convex/lib/nextStep';
import { lastDays, timesOf } from '@/lib/dates';
import { useNow } from '@/lib/useNow';

export default function OverviewPage() {
  const { me } = useViewer();
  const [now] = useState(Date.now);
  const since = timesOf(lastDays(WEEK_DAYS, now)).from;
  const week = useQuery(api.overview.week, me.isAdmin ? { now, since } : 'skip');
  const requests = useQuery(api.requests.counts);
  const looped = useQuery(api.loops.recent, me.isAdmin ? {} : 'skip');
  const agreements = useQuery(api.settings.notices)?.toAgree ?? 0;
  const connectors = useQuery(api.connectors.list, me.isAdmin ? {} : 'skip');
  const rightNow = useNow();
  const checks = useWaitingCount();
  if (!me.isAdmin) {
    return (
      <Missing title="Only admins can open this page">Your own tools and requests are on your start page.</Missing>
    );
  }
  if (!week || !requests || !looped || !connectors) return <PageLoading title="This week" />;
  const { needs, changed, numbers, month, minPeople, pilot, finished } = week;
  const missing = `Hidden, because fewer than ${minPeople} people are behind it so far.`;
  return (
    <Page title="This week" intro="What needs you, what changed, and how it is going.">
      <Section title="Needs you" aside={<ButtonLink href="/wishes">Wishes for new tools</ButtonLink>}>
        <NeedsYou
          needs={needs}
          waiting={{
            looped,
            requests: requests.yours,
            others: requests.others,
            checks,
            agreements,
            offline: connectors.filter((connector) => isMissed(connector, rightNow)),
          }}
        />
      </Section>
      {pilot && <Pilot pilot={pilot} />}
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
            changesFact(numbers.changes, missing),
          ]}
        />
      </Section>
      {!pilot && (
        <Section
          title="Start small"
          note={lessonOf(finished[0]) ?? 'Open up to three tools for one group for 30 days, then decide.'}
        >
          <ButtonLink href="/overview/pilot">Set up a pilot</ButtonLink>
        </Section>
      )}
      {finished.length > 0 && (
        <Section title="Finished pilots">
          <FinishedPilots pilots={finished} />
        </Section>
      )}
    </Page>
  );
}
