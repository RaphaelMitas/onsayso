import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { numberWords } from '../usage/words';

type Changes = NonNullable<FunctionReturnType<typeof api.report.quarter>>['changes'];

export const changesFact = (changes: Changes, missing: string) => ({
  label: 'Changes made through AI apps',
  value: changes && numberWords(changes.confirmed + changes.direct),
  note:
    changes &&
    `${numberWords(changes.confirmed)} after the person said yes, ${numberWords(changes.direct)} without asking, because the owner or the person allows it. ${numberWords(changes.stopped + changes.expired)} did not happen, because there was no yes.`,
  missing,
});
