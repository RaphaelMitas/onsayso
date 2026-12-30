'use client';

import { useMutation } from 'convex/react';
import type { FunctionArgs } from 'convex/server';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { peopleWords, plural } from '@/convex/lib/describe';
import { focusTitle } from '@/lib/focusOnMount';
import { problemOf, useRun } from '@/lib/useRun';
import { doingWords, firstName, joinWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { Problem } from '../ui/Message';
import { notify, notifyProblem } from '../ui/Notice';
import { Rows } from '../ui/Rows';
import { Status } from '../ui/Status';
import { DecisionBar, DecisionButtons } from './DecisionBar';
import { NoteDialog } from './NoteDialog';
import type { InboxRequest } from './RequestRow';
import { RequestRow } from './RequestRow';

type Decision = FunctionArgs<typeof api.requests.decideTogether>['decision'];

const doneWords = { open: 'Opened for', once: 'Allowed once for', decline: 'Declined for' } satisfies Record<
  Decision['type'],
  string
>;

const kindOf = ({ tool, level, isBeyond }: InboxRequest) => `${tool.slug} ${level} ${isBeyond}`;

export function WaitingList({ requests, me }: { requests: InboxRequest[]; me: string }) {
  const decide = useMutation(api.requests.decideTogether);
  const undo = useMutation(api.requests.undo);
  const { run, pending, problem } = useRun();
  const [read, setRead] = useState<InboxRequest[]>([]);
  const [isDeclining, setIsDeclining] = useState(false);
  const isChosen = (request: InboxRequest) =>
    read.some(({ id, version }) => id === request.id && version === request.version);
  const chosen = requests.filter(isChosen);
  const hasTwin = (request: InboxRequest) =>
    requests.some((other) => other.id !== request.id && kindOf(other) === kindOf(request));

  const choose = (request: InboxRequest, isOn: boolean) => {
    const same = chosen.filter((other) => other.id !== request.id && kindOf(other) === kindOf(request));
    setRead(isOn ? [...same, request] : same);
  };
  const takeBack = async (requestIds: InboxRequest['id'][]) => {
    try {
      const { undone, problem: left } = await undo({ requestIds });
      const again = plural(undone, 'request waits again', 'requests wait again');
      if (left) notifyProblem(`${again}. ${left}`);
      else notify(again);
    } catch (error) {
      notifyProblem(problemOf(error));
    }
  };
  const send = async (decision: Decision) => {
    const requestIds = chosen.map(({ id }) => id);
    await decide({
      requests: chosen.map(({ id, level, version }) => ({ requestId: id, seen: { level, version } })),
      decision,
    });
    setRead([]);
    notify(`${doneWords[decision.type]} ${peopleWords(chosen.length)}`, {
      label: 'Undo',
      onAction: () => takeBack(requestIds),
    });
    focusTitle();
  };

  const [first] = chosen;
  const personal = chosen.filter(({ isForAsker }) => isForAsker).map(({ person }) => firstName(person));
  const canOnce = chosen.every((request) => request.canOnce);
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
          <div className="grid gap-2 max-md:max-h-[35dvh] max-md:overflow-y-auto">
            {personal.length > 0 && (
              <p>
                <Status tone="no">This is for {joinWords(personal)} personally.</Status>
              </p>
            )}
            {canOnce && (
              <p className="wrap-anywhere">Only this once: {chosen.map(({ wantedTo }) => wantedTo).join('. ')}.</p>
            )}
            {!first.isBeyond && (
              <p className={canOnce ? 'text-soft' : ''}>
                {canOnce && 'Or from now on: '}
                {joinWords(chosen.map(({ person }) => person))} can {doingWords(first.titles, first.level)} in{' '}
                {first.tool.name} until {first.standsInFor ? `${firstName(first.standsInFor)} closes` : 'you close'} it.
              </p>
            )}
          </div>
          <Problem>{problem}</Problem>
          <DecisionButtons>
            {canOnce && (
              <Button look="primary" pending={pending} onClick={() => void run(() => send({ type: 'once' }))}>
                Only this once
              </Button>
            )}
            {!first.isBeyond && (
              <Button
                look={canOnce ? 'secondary' : 'primary'}
                pending={pending}
                onClick={() => void run(() => send({ type: 'open' }))}
              >
                Open for {peopleWords(chosen.length)}
              </Button>
            )}
            <Button onClick={() => setIsDeclining(true)}>Decline all</Button>
            <Button onClick={() => setRead([])}>Cancel</Button>
          </DecisionButtons>
        </DecisionBar>
      )}
      {isDeclining && (
        <NoteDialog
          title={`Decline ${chosen.length === 1 ? 'this request' : `these ${chosen.length} requests`}?`}
          label="What should they do instead?"
          hint="Optional. Everyone you decline reads this."
          confirm={(note) => (note ? 'Decline and send' : 'Decline')}
          onSend={async (note) => await send({ type: 'decline', note })}
          onClose={() => setIsDeclining(false)}
        />
      )}
    </div>
  );
}
