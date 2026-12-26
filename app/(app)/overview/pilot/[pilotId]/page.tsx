'use client';

import { useQuery } from 'convex/react';
import { useParams } from 'next/navigation';
import { PilotResult } from '@/components/overview/PilotResult';
import { useViewer } from '@/components/shell/viewer';
import { ButtonLink } from '@/components/ui/Button';
import { Missing, PageLoading } from '@/components/ui/Page';
import { api } from '@/convex/_generated/api';
import { decisionWords } from '@/convex/lib/describe';
import { joinWords, upperFirst } from '@/lib/words';

export default function FinishedPilotPage() {
  const { me } = useViewer();
  const { pilotId } = useParams<{ pilotId: string }>();
  const pilot = useQuery(api.pilots.finished, me.isAdmin ? { pilotId } : 'skip');
  if (!me.isAdmin) return <Missing title="Only admins can open this page">Ask an admin to print it for you.</Missing>;
  if (pilot === undefined) return <PageLoading title="How the pilot went" />;
  if (!pilot) return <Missing title="This pilot is not here">Finished pilots are listed under This week.</Missing>;
  const { decision, words, endedBy, closed, groupName } = pilot;
  return (
    <PilotResult pilot={pilot} endedAt={pilot.endedAt} title={`How the pilot with ${groupName} went`}>
      <div className="grid max-w-prose gap-1">
        <p className="text-2xl leading-8 font-semibold tracking-tight">{upperFirst(decisionWords[decision])}</p>
        <p className="text-base">“{words}”</p>
        <p className="text-soft">
          Written by {endedBy}.{' '}
          {closed.length > 0 ? `Now as before the pilot: ${joinWords(closed)}.` : 'Nothing was closed.'}
        </p>
      </div>
      {decision === 'change' && (
        <ButtonLink href="/overview/pilot" className="mt-4 print:hidden">
          Set up another pilot
        </ButtonLink>
      )}
    </PilotResult>
  );
}
