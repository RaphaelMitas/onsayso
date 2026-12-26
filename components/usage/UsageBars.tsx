import { Meter, MeterIndicator, MeterTrack, MeterValue } from '@ui-sdk/react/meter';
import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';

export type ToolUsage = FunctionReturnType<typeof api.usage.month>['tools'][number];

const series = [
  { name: 'Claude', color: 'bg-series-1' },
  { name: 'Browser', color: 'bg-series-2' },
  { name: 'Cursor', color: 'bg-series-3' },
  { name: 'ChatGPT', color: 'bg-series-4' },
];
const other = { name: 'Other agents', color: 'bg-series-other' };

const seriesOf = (name: string) => series.find((entry) => name.startsWith(entry.name)) ?? other;

const number = new Intl.NumberFormat('en-GB');

const usesWords = (uses: number) => `${number.format(uses)} ${uses === 1 ? 'use' : 'uses'}`;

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
            <span aria-hidden="true" className={`size-2.5 rounded-[3px] ${entry.color}`} />
            {entry.name}
          </li>
        ))}
    </ul>
  );
}

export function UsageBar({ tool, most }: { tool: ToolUsage; most: number }) {
  if (!tool.uses) return <p className="text-soft">Not used this month.</p>;
  const parts = grouped(tool);
  return (
    <div className="grid gap-1.5">
      <Meter
        aria-label={tool.name}
        value={tool.uses}
        max={most}
        format={usesWords}
        className="flex h-6 items-center gap-2.5"
      >
        <MeterTrack className="flex-1">
          <MeterIndicator className="flex h-3.5 min-w-2 gap-0.5 overflow-hidden rounded-r-sm transition-[width] duration-300">
            {parts.map((part) => (
              <span key={part.name} className={part.color} style={{ flexGrow: part.uses }} />
            ))}
          </MeterIndicator>
        </MeterTrack>
        <MeterValue className="w-24 text-right font-medium tabular-nums" />
      </Meter>
      <p className="text-soft">{parts.map((part) => `${part.name} ${number.format(part.uses)}`).join(', ')}</p>
    </div>
  );
}

export function TooFewPeople({ minPeople }: { minPeople: number }) {
  return <p className="text-soft">Fewer than {minPeople} people used this, so no numbers.</p>;
}
