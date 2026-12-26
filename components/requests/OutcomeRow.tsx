'use client';

import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { useNow } from '@/lib/useNow';
import { doingWords, lowerFirst, whenWords } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { PlusIcon } from '../ui/icons';
import { PersonMark, ToolMark } from '../ui/marks';
import { Row } from '../ui/Rows';
import { Status } from '../ui/Status';
import type { Outcome } from './outcomeWords';
import { deciderWords, stateOf } from './outcomeWords';
import { deciderName, waitWords } from './waitWords';

type Decided = FunctionReturnType<typeof api.requests.decided>[number];

export function DecidedRow({ request }: { request: Decided }) {
  const { me } = useViewer();
  const now = useNow();
  const { tone, word } = stateOf(request);
  const less = request.status === 'approved' && !request.once && request.level === 'look' ? ' to look things up' : '';
  const who = request.openedForGroup ? ` for ${request.openedForGroup}` : '';
  const by = deciderWords(request, me.name);
  return (
    <Row
      href={`/requests/${request.id}`}
      mark={<PersonMark name={request.person} />}
      title={`${request.isMine ? 'You asked' : `${request.person} wanted`} to ${doingWords(request.titles, 'change')} in ${request.tool.name}`}
      meta={
        <>
          <p>
            <Status tone={tone}>{`${word}${less}${who}`}</Status> by {by === 'You' ? 'you' : by}{' '}
            {whenWords(request.at, now)}
          </p>
          {request.note && <p>“{request.note}”</p>}
        </>
      }
    />
  );
}

export function MyRequestRow({ request }: { request: Outcome }) {
  const now = useNow();
  const { company } = useViewer();
  const { tone, word } = stateOf(request);
  const isWaiting = request.status === 'waiting';
  const [, ...next] = waitWords(request, company.sendsMail);
  const waiting = request.question ? 'You have a question to answer' : `Waiting for ${deciderName(request)}`;
  const decidedBy = request.decidedBy && !isWaiting ? ` by ${deciderWords(request)}` : '';
  return (
    <Row
      href={`/requests/${request.id}`}
      mark={<ToolMark slug={request.tool.slug} name={request.tool.name} />}
      title={request.tool.name}
      meta={
        <>
          <p>“{request.reason}”</p>
          <p>
            <Status tone={tone}>{isWaiting ? waiting : word}</Status>
            {isWaiting ? ', asked' : decidedBy} {lowerFirst(whenWords(request.at, now))}
          </p>
          {isWaiting && !request.question && <p>{next.join(' ')}</p>}
          {request.question && <p className="text-ink">“{request.question}”</p>}
          {request.note && <p>“{request.note}”</p>}
        </>
      }
    />
  );
}

type Wish = FunctionReturnType<typeof api.wishes.list>['waiting'][number];

const wishStates = {
  waiting: { tone: 'wait', word: 'Waiting' },
  added: { tone: 'ok', word: 'Here now' },
  declined: { tone: 'no', word: 'Declined' },
} as const;

export function MyWishRow({ wish, admins }: { wish: Wish; admins: string[] }) {
  const now = useNow();
  const { tone, word } = wishStates[wish.status];
  const isWaiting = wish.status === 'waiting';
  return (
    <Row
      href={wish.tool ? `/tools/${wish.tool.slug}` : '/wishes'}
      mark={
        <span className="grid size-8.5 flex-none place-items-center rounded-lg border border-dashed border-edge text-soft">
          <PlusIcon className="size-4" />
        </span>
      }
      title={wish.tool?.name ?? 'A tool that is not here yet'}
      meta={
        <>
          <p>“{wish.text}”</p>
          <p>
            <Status tone={tone}>{isWaiting ? `Waiting for ${deciderName({ decider: null, admins })}` : word}</Status>
            {isWaiting || !wish.answeredBy ? '' : ` by ${wish.answeredBy}`}, asked{' '}
            {lowerFirst(whenWords(wish.askedAt, now))}
          </p>
          {wish.note && <p>“{wish.note}”</p>}
        </>
      }
    />
  );
}
