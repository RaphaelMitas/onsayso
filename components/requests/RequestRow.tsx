'use client';

import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { useNow } from '@/lib/useNow';
import { DAY, firstName, momentWords } from '@/lib/words';
import { Checkbox } from '../ui/Choices';
import { NextIcon } from '../ui/icons';
import { PersonMark } from '../ui/marks';
import { Row, Tag } from '../ui/Rows';
import { Status } from '../ui/Status';
import { ForAsker } from './ForAsker';
import { askedTitle } from './outcomeWords';

export type InboxRequest = FunctionReturnType<typeof api.requests.inbox>['yours'][number];

type RequestRowProps = {
  request: InboxRequest;
  showOwner?: boolean;
  chosen?: boolean;
  onChoose?: (chosen: boolean) => void;
};

export function RequestRow({ request, showOwner = false, chosen = false, onChoose }: RequestRowProps) {
  const now = useNow();
  const { person, question } = request;
  return (
    <Row
      href={`/requests/${request.id}`}
      mark={
        <>
          {onChoose && (
            <label className="relative z-1 -my-2 -ml-2 grid size-9 place-items-center max-md:size-11">
              <span className="sr-only">Choose the request of {person}</span>
              <Checkbox checked={chosen} onChange={onChoose} />
            </label>
          )}
          <PersonMark name={person} />
        </>
      }
      title={askedTitle(request)}
      tag={now - request.askedAt > DAY && !question && <Tag>Waiting for more than a day</Tag>}
      meta={
        <>
          {request.isForAsker && <ForAsker person={person} />}
          {request.reasons.map((reason) => (
            <p key={reason} className="whitespace-pre-wrap text-ink">
              “{reason}”
            </p>
          ))}
          {request.wantedTo && (
            <p>
              {request.agent ?? 'The AI app'} wanted to: <span className="text-ink">{request.wantedTo}</span>
            </p>
          )}
          <p>
            {question && <Status tone="wait">{`Waiting for ${firstName(person)} to answer “${question}”. `}</Status>}
            {request.agent ? `Asked through ${request.agent}` : 'Asked'} {momentWords(request.askedAt, now)}
            {showOwner && request.owner && `. ${firstName(request.owner)} runs this tool.`}
            {request.standsInFor && `. You decide for ${firstName(request.standsInFor)}.`}
          </p>
        </>
      }
      aside={<NextIcon className="size-4 text-soft max-sm:hidden" />}
    />
  );
}
