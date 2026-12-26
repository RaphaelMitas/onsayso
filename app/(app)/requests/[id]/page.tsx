'use client';

import { useQuery } from 'convex/react';
import { useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { DecideForm } from '@/components/requests/DecideForm';
import { MyRequest } from '@/components/requests/MyRequest';
import { RequestChain } from '@/components/requests/RequestChain';
import type { RequestDetails } from '@/components/requests/RequestReason';
import { RequestReason } from '@/components/requests/RequestReason';
import { RequestResult } from '@/components/requests/RequestResult';
import { ToolMark } from '@/components/ui/marks';
import { Hint } from '@/components/ui/Message';
import { Missing, Page, PageLoading } from '@/components/ui/Page';
import { api } from '@/convex/_generated/api';
import { doingWords, firstName } from '@/lib/words';

const back = { href: '/requests', label: 'Requests' };

export default function RequestPage() {
  const { id } = useParams<{ id: string }>();
  const request = useQuery(api.requests.get, { requestId: id });
  const [decidedHere, setDecidedHere] = useState<string | null>(null);

  if (request === undefined) return <PageLoading />;
  if (request === null) {
    return (
      <Missing title="You can’t see this request">
        Only the person who asked, the owner of the tool and admins can open it. It may also be gone.
      </Missing>
    );
  }

  const { tool } = request;
  const mark = <ToolMark slug={tool.slug} name={tool.name} size="large" />;
  if (request.status !== 'waiting') {
    return <RequestResult request={request} mark={mark} back={back} focus={decidedHere === id} />;
  }
  return (
    <WaitingRequest
      key={request.id}
      live={request}
      mark={mark}
      isBack={decidedHere === id}
      onDecided={() => setDecidedHere(id)}
    />
  );
}

function newsWords(read: RequestDetails, live: RequestDetails) {
  const name = firstName(live.person.name);
  if (live.level !== read.level) {
    const more = live.level === 'change' ? 'now also wants' : 'now only wants';
    return `${name} ${more} to ${doingWords(live.can[live.level], live.level)}.`;
  }
  const isAnswer = live.question && !live.question.isOpen && !(read.question && !read.question.isOpen);
  if (isAnswer) return `${name} answered: “${live.reason}”`;
  const { attempt } = live;
  if (attempt && read.attempt && attempt.label !== read.attempt.label) {
    return `This changed. Now: ${attempt.label}. Before: ${read.attempt.label}.`;
  }
  return `${name} just added something to this request.`;
}

type WaitingRequestProps = { live: RequestDetails; mark: ReactNode; isBack: boolean; onDecided: () => void };

function WaitingRequest({ live, mark, isBack, onDecided }: WaitingRequestProps) {
  const [read, setRead] = useState(live);
  const [hasRead, setHasRead] = useState(isBack);
  const isStale = !live.isMine && read.version !== live.version;
  const { level, version, reason, reasons, agent, attempt, question, facts } = isStale ? read : live;
  const request = { ...live, level, version, reason, reasons, agent, attempt, question, facts };
  const { tool, person, can, isMine } = request;
  const doing = doingWords(can[level], level);
  return (
    <Page
      back={back}
      mark={mark}
      focusTitle={hasRead}
      title={isMine ? `You asked for ${tool.name}` : `${firstName(person.name)} wants to ${doing} in ${tool.name}`}
      intro={isMine ? `To ${doing}.` : [person.name, person.team].filter(Boolean).join(', ')}
    >
      <div className="grid gap-6 max-md:gap-4">
        <div className={isMine ? '' : 'max-md:hidden'}>
          <RequestChain request={request} />
        </div>
        <RequestReason request={request} />
        {isMine && <MyRequest request={request} onWithdrawn={onDecided} />}
        {request.isPaused && !isMine && (
          <Hint>
            {firstName(person.name)} is paused. This request waits until {firstName(person.name)} is back.
          </Hint>
        )}
        {request.canDecide && !request.isPaused && (
          <DecideForm
            key={version}
            request={request}
            news={isStale ? newsWords(read, live) : null}
            onRead={() => {
              setRead(live);
              setHasRead(true);
            }}
            onDecided={onDecided}
            heading={isMine ? 'You are the only admin, so you can decide this yourself.' : null}
          />
        )}
      </div>
    </Page>
  );
}
