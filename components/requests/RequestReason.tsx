'use client';

import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { useNow } from '@/lib/useNow';
import { momentWords } from '@/lib/words';

export type RequestDetails = NonNullable<FunctionReturnType<typeof api.requests.get>>;

export function RequestReason({ request }: { request: RequestDetails }) {
  const now = useNow();
  return (
    <figure>
      <blockquote className="border-l-2 border-ink pl-4 text-lg leading-7 wrap-anywhere">“{request.reason}”</blockquote>
      <figcaption className="mt-1.5 pl-4.5 text-soft">
        {request.agent ? `Written by ${request.agent}` : `Written by ${request.isMine ? 'you' : request.person.name}`}{' '}
        {momentWords(request.askedAt, now)}
      </figcaption>
    </figure>
  );
}
