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
  const pilot = useQuery(api.pilots.running, me.isAdmin ? { now } : 'skip');
  if (!me.isAdmin)
    return <Missing title="An admin sets up a pilot">Ask an admin if your group wants to start.</Missing>;
  if (pilot === undefined) return <PageLoading title="Start small" />;
  if (!pilot) {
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
  const { groupName, tools } = pilot;
  return (
    <Page
      key="started"
      title={`The pilot with ${groupName} is on`}
      focusTitle
      back={back}
      intro={`${plural(tools.length, 'tool is', 'tools are')} open for them. Now send them this message.`}
    >
      <CopyBlock
        isProse
        label={`Message to ${groupName}`}
        text={pilotMessage({ origin: window.location.origin, tools: tools.map(({ name }) => name) })}
      />
      <ButtonLink href="/overview" className="justify-self-start">
        See how it goes under This week
      </ButtonLink>
    </Page>
  );
}
