'use client';

import { useQuery } from 'convex/react';
import Link from 'next/link';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';

export function WentAhead({ actionId }: { actionId?: Id<'actions'> }) {
  const rows = useQuery(api.pastUses.wentAhead) ?? [];
  return rows
    .filter((row) => !actionId || row.actionId === actionId)
    .map((row) => (
      <span key={row.actionId} className="block">
        {!actionId && (
          <>
            <Link href={`/tools/${row.slug}?tab=actions`} className="underline underline-offset-3">
              {row.title}
            </Link>
            {': '}
          </>
        )}
        {row.count} went ahead by {row.count === 1 ? 'itself' : 'themselves'} in the last 24 hours, {row.sum}
        {row.count === 1 ? '' : ' together'}.
      </span>
    ));
}
