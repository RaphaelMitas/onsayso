'use client';

import { useMutation, useQuery } from 'convex/react';
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { useCallback, useState } from 'react';
import { api } from '@/convex/_generated/api';
import { peopleWords } from '@/convex/lib/describe';
import { isInBrowser, ownSignIn } from '@/lib/doors';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { doingWords, firstName, momentWords } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { ReviewChanges } from '../access/ReviewChanges';
import { BackToWatching } from '../watch/BackToWatching';
import { Button, ButtonLink } from '../ui/Button';
import { CopyBlock } from '../ui/Copy';
import { Offer, Problem } from '../ui/Message';
import { Page } from '../ui/Page';
import { Status } from '../ui/Status';
import { ForAsker } from './ForAsker';
import { deciderWords, endOf } from './outcomeWords';
import { RequestChain } from './RequestChain';
import type { RequestDetails } from './RequestReason';
import { RequestReason } from './RequestReason';

type ResultProps = {
  request: RequestDetails;
  mark: ReactNode;
  back: { href: string; label: string };
  focus: boolean;
};

const onceStates = {
  ready: { tone: 'ok', word: 'Allowed once', text: 'It has not been used yet. Nothing else was opened.' },
  gone: { tone: 'off', word: 'Allowed once', text: 'It ended before it was used. Nothing else was opened.' },
} as const;

const endings: Record<string, string> = {
  failed: ' It did not work.',
  refused: ' It did not work.',
  unknown: ' It is not clear if it worked.',
};

function usedState({ label, status }: NonNullable<RequestDetails['became']>) {
  const ending = (status && endings[status]) ?? '';
  const text = `It was used${label ? `: ${label}` : ''}.${ending} Nothing else was opened.`;
  return { tone: 'ok' as const, word: 'Allowed once', text };
}

const isClosed = ({ status, once, openNow }: RequestDetails) => status === 'approved' && !once && !openNow;

function resultOf(request: RequestDetails, me: string) {
  const decider = deciderWords(request, me);
  const { tool, person, isMine, isPaused, openedFor, once, takenBack } = request;
  const name = firstName(person.name);
  const level = request.openNow ?? request.openedLevel ?? request.level;
  const who = openedFor && openedFor.subject.type !== 'person' ? openedFor.name : isMine ? 'you' : name;
  const doing = doingWords(level === 'change' ? [...request.can.look, ...request.can.change] : request.can.look, level);
  const isGroup = openedFor?.subject.type === 'group';
  const nothing = 'Nothing was opened.';
  const isStillThere = openedFor?.subject.type === 'person' && !request.isGrantOpen;
  if (takenBack) {
    const { by } = endOf(request, takenBack.at, me);
    return {
      tone: 'off' as const,
      word: 'Taken back',
      title: `${by} took back what was allowed once${isMine ? '' : ` for ${name}`}`,
      text: `${decider} allowed it once. It was not used, and nothing else was opened.`,
    };
  }
  if (once) {
    const state = request.became ? usedState(request.became) : once === 'gone' ? onceStates.gone : onceStates.ready;
    return { ...state, title: `${decider} allowed this once${isMine ? '' : ` for ${name}`}` };
  }
  if (isPaused && isClosed(request) && request.isGrantOpen) {
    return {
      tone: 'off' as const,
      word: 'Paused',
      title: `${tool.name} was opened for ${who}`,
      text: `${name} is paused and can’t use anything now. When ${name} is back, this is open again.`,
    };
  }
  if (isClosed(request)) {
    return {
      tone: 'off' as const,
      word: 'Closed since',
      title: `${tool.name} was opened for ${who}, closed since`,
      text: `${who === 'you' ? 'You' : who} can’t use it now.`,
    };
  }
  return {
    approved: {
      tone: 'ok' as const,
      word: 'Open',
      title: `${tool.name} is open for ${who}`,
      text: `${isMine ? 'You' : isGroup ? `${peopleWords(openedFor.size)}` : name} can now ${doing} ${isInBrowser(tool.browser) ? 'in the browser and through' : 'through'} ${isMine ? 'your' : 'their'} AI apps.${tool.browser === 'own' ? ` ${ownSignIn(tool.name)}` : ''}${isStillThere ? ' This answer was closed again, but it is still open another way, for example through a group.' : ''}`,
    },
    declined: {
      tone: 'no' as const,
      word: 'Declined',
      title: `${decider} declined ${isMine ? 'your' : `${name}’s`} request`,
      text: nothing,
    },
    withdrawn: {
      tone: 'off' as const,
      word: request.note ? 'Closed' : 'Withdrawn',
      title: request.note ? 'This went ahead already' : `${isMine ? 'You' : name} withdrew the request`,
      text: request.note ? '' : nothing,
    },
    waiting: { tone: 'wait' as const, word: 'Waiting', title: tool.name, text: '' },
  }[request.status];
}

export function RequestResult({ request, mark, back, focus }: ResultProps) {
  const { me } = useViewer();
  const now = useNow();
  const { tool, isMine } = request;
  const result = resultOf(request, me.name);
  const ended = endOf(request, request.decidedAt ?? 0, me.name);
  const isLess = request.openedLevel === 'look' && request.level === 'change';
  return (
    <Page
      back={back}
      mark={mark}
      title={result.title}
      focusTitle={focus}
      intro={
        <>
          {!isClosed(request) && <Status tone={result.tone}>{result.word}</Status>}
          {request.decidedAt && request.status !== 'withdrawn' && (
            <>
              {isClosed(request) ? 'Opened' : ''} by {ended.by === 'You' ? 'you' : ended.by}{' '}
              {momentWords(ended.at, now)}
            </>
          )}
          {isClosed(request) && (
            <>
              . <Status tone={result.tone}>{result.word}</Status>
            </>
          )}
        </>
      }
    >
      <RequestChain request={request} />
      <div className="grid gap-3">
        {!isMine && request.facts?.isForAsker && <ForAsker person={request.person.name} />}
        <p className="max-w-prose text-base wrap-anywhere">
          {result.text}
          {isLess && isMine && ' That is less than you asked for.'}
        </p>
        {request.note && (
          <p className="max-w-prose text-base">
            {request.decidedBy === me.name ? 'You' : firstName(request.decidedBy ?? 'Someone')} wrote:{' '}
            <span className="font-medium wrap-anywhere">“{request.note}”</span>
          </p>
        )}
        {request.status === 'approved' && tool.account === 'personal' && (
          <p className="max-w-prose text-soft">
            {isMine ? 'You also need your' : `${firstName(request.person.name)} also needs their`} own account in{' '}
            {tool.name}.
          </p>
        )}
        {isMine && request.goOn && request.agent && (
          <div className="grid max-w-prose gap-2">
            <p className="text-base">
              If {request.agent} is still waiting, it carries on by itself. If it has stopped, tell it:
            </p>
            <CopyBlock text={request.goOn} label={`What to tell ${request.agent}`} isProse />
          </div>
        )}
        {isMine ? <AskerSteps request={request} /> : <DeciderSteps request={request} now={now} />}
      </div>
      <RequestReason request={request} />
    </Page>
  );
}

function AskerSteps({ request }: { request: RequestDetails }) {
  const seen = useMutation(api.requests.seen);
  const { id: requestId, tool } = request;
  const markSeen = useCallback(
    (node: HTMLElement | null) => {
      if (node) void seen({ requestId });
    },
    [seen, requestId],
  );
  return (
    <div ref={markSeen} className="mt-1 flex flex-wrap gap-2">
      <ButtonLink href={`/tools/${tool.slug}`}>Go to {tool.name}</ButtonLink>
    </div>
  );
}

function DeciderSteps({ request, now }: { request: RequestDetails; now: number }) {
  const { tool, person, undoUntil, once, openedFor, limitOffer } = request;
  const isWatching = useSearchParams().get('from') === 'watch';
  const inbox = useQuery(api.requests.inbox);
  const waiting = inbox?.yours ?? [];
  const undo = useMutation(api.requests.undo);
  const takeBack = useMutation(api.passes.takeBack);
  const { run, pending, problem } = useRun();
  const [isClosing, setIsClosing] = useState(false);
  const canClose = request.canManage && request.isGrantOpen && openedFor?.subject.type !== 'everyone';
  const canUndo = undoUntil !== null && now < undoUntil;
  const [next] = waiting;
  return (
    <>
      <Problem>{problem}</Problem>
      {inbox && !next && <p className="text-soft">Nobody else is waiting for you.</p>}
      <div className="mt-1 flex flex-wrap gap-2">
        {isWatching && <BackToWatching person={person.name} />}
        {next && (
          <ButtonLink href={`/requests/${next.id}`} look={isWatching ? 'secondary' : 'primary'}>
            Next request ({waiting.length} left)
          </ButtonLink>
        )}
        {canUndo && (
          <Button
            pending={pending}
            onClick={() => void run(async () => void (await undo({ requestIds: [request.id] })))}
          >
            Undo
          </Button>
        )}
        {once === 'ready' && !canUndo && (
          <Button
            look="danger"
            pending={pending}
            onClick={() => void run(async () => void (await takeBack({ requestId: request.id })))}
          >
            Take it back
          </Button>
        )}
        {canClose && openedFor && (
          <Button look="danger" onClick={() => setIsClosing(true)}>
            Close for {openedFor.subject.type === 'person' ? firstName(openedFor.name) : openedFor.name}
          </Button>
        )}
        {request.canManage && request.status === 'approved' && (
          <ButtonLink href={`/tools/${tool.slug}?tab=people`}>See who can use {tool.name}</ButtonLink>
        )}
      </div>
      {limitOffer && (
        <Offer
          action={
            <ButtonLink href={`/tools/${tool.slug}?tab=actions&limit=${limitOffer.action}`}>Set a limit</ButtonLink>
          }
        >
          <span className="font-medium">Let small ones go ahead, for people with access?</span> With a limit of{' '}
          {limitOffer.upTo}, {limitOffer.ahead} of the last {limitOffer.of} would not have needed a yes.
        </Offer>
      )}
      {isClosing && openedFor && (
        <ReviewChanges
          changes={[{ tool, subject: openedFor.subject, subjectName: openedFor.name, level: null }]}
          onSaved={() => setIsClosing(false)}
          onClose={() => setIsClosing(false)}
        />
      )}
    </>
  );
}
