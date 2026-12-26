import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { peopleWords, plural } from '@/convex/lib/describe';
import { upperFirst } from '@/lib/words';
import { Bar } from '../ui/Bar';
import { numberWords } from './words';

export type ToolUsage = FunctionReturnType<typeof api.usage.month>['tools'][number];

const series = [
  { name: 'Claude', color: 'bg-series-1' },
  { name: 'Browser', color: 'bg-series-2' },
  { name: 'Cursor', color: 'bg-series-3' },
  { name: 'ChatGPT', color: 'bg-series-4' },
];
const other = { name: 'Other AI apps', color: 'bg-series-other' };

const seriesOf = (name: string) => series.find((entry) => name.startsWith(entry.name)) ?? other;

export const usesWords = (uses: number) => `${numberWords(uses)} ${uses === 1 ? 'use' : 'uses'}`;

function grouped({ through }: ToolUsage) {
  return [...series, other].flatMap((entry) => {
    const uses = through
      .filter(({ name }) => seriesOf(name) === entry)
      .reduce((sum, { uses: count }) => sum + count, 0);
    return uses > 0 ? [{ ...entry, uses }] : [];
  });
}

export function UsageLegend({ tools }: { tools: ToolUsage[] }) {
  const used = new Set(tools.flatMap(grouped).map((entry) => entry.name));
  return (
    <ul aria-label="Used through" className="flex flex-wrap gap-x-4 gap-y-1 text-soft">
      {[...series, other]
        .filter((entry) => used.has(entry.name))
        .map((entry) => (
          <li key={entry.name} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`size-2.5 rounded-[3px] [print-color-adjust:exact] ${entry.color}`} />
            {entry.name}
          </li>
        ))}
    </ul>
  );
}

export function UsageBar({ tool, most }: { tool: ToolUsage; most: number }) {
  if (!tool.uses) return <p className="text-soft">Not used this month.</p>;
  const parts = grouped(tool);
  const rest = tool.uses - parts.reduce((sum, part) => sum + part.uses, 0);
  const words = [
    ...(tool.people ? [`${tool.people.isAtLeast ? 'at least ' : ''}${peopleWords(tool.people.count)}`] : []),
    ...parts.map((part) => `${part.name} ${numberWords(part.uses)}`),
    ...(rest > 0 ? [`${plural(rest, 'use', 'uses')} through something else`] : []),
  ];
  return (
    <div className="grid gap-1">
      <Bar label={tool.name} value={tool.uses} most={most} words={usesWords}>
        {parts.map((part) => (
          <span key={part.name} className={part.color} style={{ flexGrow: part.uses }} />
        ))}
        {rest > 0 && <span className={other.color} style={{ flexGrow: rest }} />}
      </Bar>
      <p className="text-soft">{upperFirst(words.join(' · '))}</p>
    </div>
  );
}

export function TooFewPeople({ minPeople }: { minPeople: number }) {
  return <p className="text-soft">Fewer than {minPeople} people used this, so no numbers.</p>;
}

export function WhyNoNames({ minPeople }: { minPeople: number }) {
  return (
    <p className="max-w-prose text-soft">
      Why there are no names: these numbers show whether a tool is worth having, not how hard someone works. Below{' '}
      {minPeople} people a number could point at one person, so it stays hidden, for admins too. A tool’s share per AI
      app can still come from one person.
    </p>
  );
}
