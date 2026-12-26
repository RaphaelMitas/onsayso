import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { dayMonth } from '@/lib/words';

type Once = Pick<FunctionReturnType<typeof api.tools.whoCanUse>['once'][number], 'label' | 'openedBy' | 'openedAt'>;

export const onceWords = (name: string, { label }: Once) => `${name} may do one thing once: ${label}`;

export const onceMeta = ({ openedBy, openedAt }: Once) =>
  `Allowed by ${openedBy} on ${dayMonth(openedAt)}, not used yet`;
