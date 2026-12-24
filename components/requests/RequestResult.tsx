'use client';

import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { peopleWords } from '@/convex/lib/describe';
import { ownSignIn } from '@/lib/doors';
import { useNow } from '@/lib/useNow';
import { doingWords, firstName, momentWords } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { BackToWatching } from '../watch/BackToWatching';
import { ButtonLink } from '../ui/Button';
import { Page } from '../ui/Page';
import { Status } from '../ui/Status';
import type { RequestDetails } from './RequestReason';
import { RequestReason } from './RequestReason';

type ResultProps = {
  request: RequestDetails;
  mark: ReactNode;
  back: { href: string; label: string };
  focus: boolean;
};

export function RequestResult({ request, mark, back, focus }: ResultProps) {
  const { me } = useViewer();
  const isWatching = useSearchParams().get('from') === 'watch';
  const now = useNow();
  const { tool, person, isMine, openedFor } = request;
  const name = firstName(person.name);
  const decider = request.decidedBy === me.name ? 'You' : firstName(request.decidedBy ?? 'Someone');
  const level = request.openedLevel ?? request.level;
  const doing = doingWords(level === 'change' ? [...request.can.look, ...request.can.change] : request.can.look, level);
  const isGroup = openedFor?.subject.type === 'group';
  const manageHref = `/tools/${tool.slug}?tab=people`;

  const results = {
    approved: {
      tone: 'ok' as const,
      word: 'Open',
      title: `${tool.name} is open for ${isGroup ? openedFor.name : isMine ? 'you' : name}`,
      text: `${isMine ? 'You' : isGroup ? `${peopleWords(openedFor.size)}` : name} can now ${doing}, ${tool.browser === 'linked' ? 'in the browser and through' : 'through'} ${isMine ? 'your' : 'their'} agents.${tool.browser === 'own' ? ` ${ownSignIn(tool.name)}` : ''}`,
    },
    declined: {
      tone: 'no' as const,
      word: 'Declined',
      title: `${decider} declined ${isMine ? 'your' : `${name}’s`} request`,
      text: 'Nothing was opened.',
    },
    withdrawn: {
      tone: 'off' as const,
      word: 'Withdrawn',
      title: `${isMine ? 'You' : name} withdrew the request`,
      text: 'Nothing was opened.',
    },
    waiting: { tone: 'wait' as const, word: 'Waiting', title: tool.name, text: '' },
  };
  const result = results[request.status];

  return (
    <Page
      back={back}
      mark={mark}
      title={result.title}
      focusTitle={focus}
      intro={
        <>
          <Status tone={result.tone}>{result.word}</Status>
          {request.decidedAt && request.status !== 'withdrawn' && (
            <>
              {' '}
              by {decider === 'You' ? 'you' : decider} {momentWords(request.decidedAt, now)}
            </>
          )}
        </>
      }
    >
      <div className="grid gap-3">
        <p className="max-w-prose text-base">{result.text}</p>
        {request.note && (
          <p className="max-w-prose text-base">
            {decider} wrote: <span className="font-medium">“{request.note}”</span>
          </p>
        )}
        {request.status === 'approved' && isMine && request.agent && (
          <p className="max-w-prose text-base">
            If {request.agent} is still waiting, it carries on by itself. If it has stopped, tell it:{' '}
            <span className="font-medium">go on</span>.
          </p>
        )}
        {request.status === 'approved' && tool.account === 'personal' && (
          <p className="max-w-prose text-soft">
            {isMine ? 'You also need your' : `${name} also needs their`} own account in {tool.name}.
          </p>
        )}
        <div className="mt-1 flex flex-wrap gap-2">
          {isMine ? (
            <ButtonLink href={`/tools/${tool.slug}`}>Go to {tool.name}</ButtonLink>
          ) : (
            <>
              {isWatching && <BackToWatching person={person.name} />}
              <ButtonLink href={manageHref}>See who can use {tool.name}</ButtonLink>
            </>
          )}
        </div>
      </div>
      <RequestReason request={request} />
    </Page>
  );
}
