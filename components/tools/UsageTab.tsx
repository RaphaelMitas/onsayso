'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { currentMonth, MonthPicker } from '../usage/MonthPicker';
import { TooFewPeople, UsageBar, UsageLegend, WhyNoNames } from '../usage/UsageBars';
import { RowsLoading, Section } from '../ui/Page';
import { Empty } from '../ui/Rows';
import type { ToolDetails } from './WhyChain';

export function UsageTab({ tool }: { tool: ToolDetails }) {
  const [latest] = useState(currentMonth);
  const [month, setMonth] = useState(latest);
  const usage = useQuery(api.usage.month, { month });
  const row = usage?.tools.find((candidate) => candidate.slug === tool.slug);
  return (
    <Section
      title="Usage"
      note="How often people and their AI apps used this tool. Never who."
      aside={<MonthPicker month={month} latest={latest} onChange={setMonth} />}
    >
      {!usage ? (
        <RowsLoading count={1} />
      ) : !row ? (
        <Empty>There are no numbers to show. An admin decides in the settings who can see them.</Empty>
      ) : (
        <div className="grid gap-3 border-y border-line py-4">
          <UsageLegend tools={[row]} />
          {row.hidden ? <TooFewPeople minPeople={usage.minPeople} /> : <UsageBar tool={row} most={row.uses} />}
          <WhyNoNames minPeople={usage.minPeople} />
        </div>
      )}
    </Section>
  );
}
