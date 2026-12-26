'use client';

import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { useNow } from '@/lib/useNow';
import { doingWords, firstName, lowerFirst, whenWords } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { PersonMark, ToolMark } from '../ui/marks';
import { Row } from '../ui/Rows';
import { Status } from '../ui/Status';
import type { Outcome } from './outcomeWords';
import { deciderWords, stateOf } from './outcomeWords';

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
      title={`${request.person} wanted to ${doingWords(request.titles, 'change')} in ${request.tool.name}`}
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
  const { tone, word } = stateOf(request);
  const isWaiting = request.status === 'waiting';
  const waiting = request.question
    ? 'You have a question to answer'
    : `Waiting for ${firstName(request.waitsFor ?? 'an admin')}`;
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
          {request.question && <p className="text-ink">“{request.question}”</p>}
          {request.note && <p>“{request.note}”</p>}
        </>
      }
    />
  );
}
