'use client';

import { useQuery } from 'convex/react';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { DecideForm } from '@/components/requests/DecideForm';
import { MyRequest } from '@/components/requests/MyRequest';
import { RequestReason } from '@/components/requests/RequestReason';
import { RequestResult } from '@/components/requests/RequestResult';
import { useViewer } from '@/components/shell/viewer';
import { ToolMark } from '@/components/ui/marks';
import { Missing, Page, PageLoading } from '@/components/ui/Page';
import { api } from '@/convex/_generated/api';
import { doingWords, firstName } from '@/lib/words';

export default function RequestPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useViewer();
  const request = useQuery(api.requests.get, { requestId: id });
  const [decidedHere, setDecidedHere] = useState(false);

  if (request === undefined) return <PageLoading title="Request" />;
  if (request === null) {
    return (
      <Missing title="You can’t see this request">
        Only the person who asked, the owner of the tool and admins can open it. It may also be gone.
      </Missing>
    );
  }

  const { tool, person } = request;
  const mark = <ToolMark slug={tool.slug} name={tool.name} size="large" />;
  const decides = request.canDecide && !request.isMine;
  const back = me.isAdmin || me.ownsTools ? { href: '/requests', label: 'Requests' } : { href: '/', label: 'Tools' };

  if (request.status !== 'waiting') {
    return <RequestResult request={request} mark={mark} back={back} focus={decidedHere} />;
  }
  const doing = doingWords(request.can[request.level], request.level);
  return (
    <Page
      back={back}
      mark={mark}
      title={
        request.isMine ? `You asked for ${tool.name}` : `${firstName(person.name)} wants to ${doing} in ${tool.name}`
      }
      intro={request.isMine ? `To ${doing}.` : [person.name, person.team].filter(Boolean).join(', ')}
    >
      <RequestReason request={request} />
      {request.isMine && <MyRequest request={request} />}
      {request.canDecide && (
        <DecideForm
          key={`${request.id}-${request.level}`}
          request={request}
          onDecided={() => setDecidedHere(true)}
          heading={decides ? null : 'You are the only admin, so you can decide this yourself.'}
        />
      )}
    </Page>
  );
}
