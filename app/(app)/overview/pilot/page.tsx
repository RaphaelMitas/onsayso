'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { PilotForm } from '@/components/overview/PilotForm';
import { pilotMessage } from '@/components/overview/pilotMessage';
import { useViewer } from '@/components/shell/viewer';
import { ButtonLink } from '@/components/ui/Button';
import { CopyBlock } from '@/components/ui/Copy';
import { Missing, Page, PageLoading } from '@/components/ui/Page';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';

const back = { href: '/overview', label: 'This week' };

export default function PilotPage() {
  const { me } = useViewer();
  const [now] = useState(Date.now);
  const week = useQuery(api.overview.week, me.isAdmin ? { now } : 'skip');
  if (!me.isAdmin)
    return <Missing title="An admin sets up a pilot">Ask an admin if your group wants to start.</Missing>;
  if (!week) return <PageLoading title="Start small" />;
  if (!week.pilot) {
    return (
      <Page
        title="Start small"
        back={back}
        intro="One group, up to three tools, 30 days. Then you decide if it goes on."
      >
        <PilotForm />
      </Page>
    );
  }
  const { group, tools, days } = week.pilot;
  return (
    <Page
      key="started"
      title={`The pilot with ${group.name} is on`}
      focusTitle
      back={back}
      intro={`${plural(tools.length, 'tool is', 'tools are')} open for them. Now send them this message.`}
    >
      <CopyBlock
        isProse
        label={`Message to ${group.name}`}
        text={pilotMessage({ origin: window.location.origin, tools: tools.map(({ name }) => name), days })}
      />
      <ButtonLink href="/overview" className="justify-self-start">
        See how it goes under This week
      </ButtonLink>
    </Page>
  );
}
