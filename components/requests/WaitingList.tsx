'use client';

import { useMutation } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { peopleWords } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { doingWords, joinWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Rows } from '../ui/Rows';
import { DecisionBar, DecisionButtons } from './DecisionBar';
import type { InboxRequest } from './RequestRow';
import { RequestRow } from './RequestRow';

const kindOf = ({ tool, level }: InboxRequest) => `${tool.slug} ${level}`;

export function WaitingList({ requests, me }: { requests: InboxRequest[]; me: string }) {
  const openTogether = useMutation(api.requests.openTogether);
  const { run, pending, problem } = useRun();
  const [read, setRead] = useState<InboxRequest[]>([]);
  const isChosen = (request: InboxRequest) =>
    read.some(({ id, version }) => id === request.id && version === request.version);
  const chosen = requests.filter(isChosen);
  const hasTwin = (request: InboxRequest) =>
    requests.some((other) => other.id !== request.id && kindOf(other) === kindOf(request));

  const choose = (request: InboxRequest, isOn: boolean) => {
    const same = chosen.filter((other) => other.id !== request.id && kindOf(other) === kindOf(request));
    setRead(isOn ? [...same, request] : same);
  };
  const open = () =>
    run(async () => {
      await openTogether({
        requests: chosen.map(({ id, level, version }) => ({ requestId: id, seen: { level, version } })),
      });
      notify(`Opened for ${peopleWords(chosen.length)}`);
      setRead([]);
    });

  const [first] = chosen;
  return (
    <div className="grid gap-4">
      <Rows>
        {requests.map((request) => (
          <RequestRow
            key={request.id}
            request={request}
            showOwner={request.owner !== me && !request.standsInFor}
            chosen={isChosen(request)}
            onChoose={hasTwin(request) ? (isOn) => choose(request, isOn) : undefined}
          />
        ))}
      </Rows>
      {first && (
        <DecisionBar>
          <p>
            {joinWords(chosen.map(({ person }) => person))} can {doingWords(first.titles, first.level)} in{' '}
            {first.tool.name}. From now on, until you close it.
          </p>
          <Problem>{problem}</Problem>
          <DecisionButtons>
            <Button look="primary" pending={pending} onClick={() => void open()}>
              Open for {peopleWords(chosen.length)}
            </Button>
            <Button onClick={() => setRead([])}>Cancel</Button>
          </DecisionButtons>
        </DecisionBar>
      )}
    </div>
  );
}
