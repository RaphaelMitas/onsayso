'use client';

import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { useNow } from '@/lib/useNow';
import { DAY, firstName, momentWords } from '@/lib/words';
import { NextIcon } from '../ui/icons';
import { PersonMark } from '../ui/marks';
import { Row, Tag } from '../ui/Rows';

type InboxRequest = FunctionReturnType<typeof api.requests.inbox>['yours'][number];

export function RequestRow({ request, showOwner = false }: { request: InboxRequest; showOwner?: boolean }) {
  const now = useNow();
  return (
    <Row
      href={`/requests/${request.id}`}
      mark={<PersonMark name={request.person} />}
      title={`${request.person} wants ${request.tool.name}`}
      tag={now - request.askedAt > DAY && <Tag>Waiting for more than a day</Tag>}
      meta={
        <>
          <p className="line-clamp-2 text-ink">“{request.reason}”</p>
          <p>
            {request.agent ? `Asked through ${request.agent}` : 'Asked'} {momentWords(request.askedAt, now)}
            {showOwner && request.owner && `. ${firstName(request.owner)} runs this tool.`}
          </p>
        </>
      }
      aside={<NextIcon className="size-4 text-soft" />}
    />
  );
}
