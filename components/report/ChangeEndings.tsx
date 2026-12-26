import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import type { Ending } from '@/convex/lib/counts';
import { endings } from '@/convex/lib/counts';
import { Bar } from '../ui/Bar';
import { numberWords } from '../usage/words';

type Changes = NonNullable<NonNullable<FunctionReturnType<typeof api.report.quarter>>['changes']>;

const words = {
  confirmed: 'The person said yes first',
  direct: 'Went ahead without asking, because the owner or the person allows it',
  stopped: 'The person said no',
  expired: 'Nobody answered within 15 minutes, so it did not happen',
  refused: 'Held back by a rule, for example because the tool was still locked',
} satisfies Record<Ending, string>;

export function ChangeEndings({ changes }: { changes: Changes }) {
  const most = Math.max(...endings.map((ending) => changes[ending]));
  return (
    <ul className="grid gap-1.5 print:gap-0.5">
      {endings.map((ending) => (
        <li key={ending} className="grid gap-x-5 sm:grid-cols-[1.3fr_1fr] sm:items-center print:grid-cols-[1.3fr_1fr]">
          <span aria-hidden="true">{words[ending]}</span>
          <Bar label={words[ending]} value={changes[ending]} most={most} words={numberWords} valueClass="w-12" />
        </li>
      ))}
    </ul>
  );
}
