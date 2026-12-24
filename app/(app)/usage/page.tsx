'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { ToolMark } from '@/components/ui/marks';
import { Page, RowsLoading } from '@/components/ui/Page';
import { Empty } from '@/components/ui/Rows';
import { currentMonth, MonthPicker } from '@/components/usage/MonthPicker';
import { TooFewPeople, UsageBar, UsageLegend } from '@/components/usage/UsageBars';
import { api } from '@/convex/_generated/api';
import { visibilityWords } from '@/lib/visibility';

export default function UsagePage() {
  const [latest] = useState(currentMonth);
  const [month, setMonth] = useState(latest);
  const usage = useQuery(api.usage.month, { month });
  const facts = useQuery(api.settings.whatWeStore);
  const used = usage?.tools.filter((tool) => tool.hidden || tool.uses > 0) ?? [];
  const unused = usage?.tools.filter((tool) => !tool.hidden && tool.uses === 0) ?? [];
  const most = Math.max(...used.map((tool) => tool.uses ?? 0));

  return (
    <Page
      title="Usage"
      intro={
        <>
          How often tools are used, and through what. The numbers never say who.
          {facts && ` ${visibilityWords[facts.usageVisibility]} can see this page.`}
        </>
      }
      actions={<MonthPicker month={month} latest={latest} onChange={setMonth} />}
    >
      {!usage ? (
        <RowsLoading />
      ) : used.length === 0 ? (
        <Empty>Nothing was used in this month, or nothing was recorded yet.</Empty>
      ) : (
        <div className="grid gap-4">
          <UsageLegend tools={used} />
          <ul className="divide-y divide-line border-y border-line">
            {used.map((tool) => (
              <li key={tool.slug} className="grid gap-x-5 gap-y-2 py-3.5 sm:grid-cols-[11rem_1fr]">
                <div className="flex items-center gap-2.5 self-start font-medium">
                  <ToolMark slug={tool.slug} name={tool.name} size="small" />
                  {tool.name}
                </div>
                {tool.hidden ? <TooFewPeople minPeople={usage.minPeople} /> : <UsageBar tool={tool} most={most} />}
              </li>
            ))}
          </ul>
          {unused.length > 0 && (
            <p className="text-soft">Not used in this month: {unused.map((tool) => tool.name).join(', ')}.</p>
          )}
        </div>
      )}
    </Page>
  );
}
