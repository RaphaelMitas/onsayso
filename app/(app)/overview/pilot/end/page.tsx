'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { PilotDecision } from '@/components/overview/PilotDecision';
import { PilotResult } from '@/components/overview/PilotResult';
import { useViewer } from '@/components/shell/viewer';
import { ButtonLink } from '@/components/ui/Button';
import { Missing, PageLoading } from '@/components/ui/Page';
import { api } from '@/convex/_generated/api';

export default function EndPilotPage() {
  const { me } = useViewer();
  const [now] = useState(Date.now);
  const pilot = useQuery(api.pilots.running, me.isAdmin ? { now } : 'skip');
  if (!me.isAdmin)
    return <Missing title="An admin ends the pilot">Tell an admin what worked and what did not.</Missing>;
  if (pilot === undefined) return <PageLoading title="How the pilot went" />;
  if (!pilot) {
    return (
      <Missing title="No pilot is running">
        <ButtonLink href="/overview">See finished pilots under This week</ButtonLink>
      </Missing>
    );
  }
  return (
    <PilotResult pilot={pilot} title={`How the pilot with ${pilot.groupName} went`}>
      <p className="hidden print:block">Still open: go on, change something or stop.</p>
      <PilotDecision pilot={pilot} />
    </PilotResult>
  );
}
