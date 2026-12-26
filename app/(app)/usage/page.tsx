'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { useViewer } from '@/components/shell/viewer';
import { ButtonLink } from '@/components/ui/Button';
import { ToolMark } from '@/components/ui/marks';
import { Numbers } from '@/components/ui/Numbers';
import { Page, RowsLoading } from '@/components/ui/Page';
import { Empty } from '@/components/ui/Rows';
import { currentMonth, MonthPicker } from '@/components/usage/MonthPicker';
import { TooFewPeople, UsageBar, UsageLegend, usesWords, WhyNoNames } from '@/components/usage/UsageBars';
import { monthName, reachedWords } from '@/components/usage/words';
import { api } from '@/convex/_generated/api';
import { monthBefore } from '@/convex/lib/months';
import { visibilityWords } from '@/lib/visibility';

export default function UsagePage() {
  const { me } = useViewer();
  const [latest] = useState(currentMonth);
  const [month, setMonth] = useState(latest);
  const usage = useQuery(api.usage.month, { month });
  const facts = useQuery(api.settings.whatWeStore);
  const seesAll = me.isAdmin || facts?.usageVisibility === 'everyone';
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
        <>
          <Numbers
            label={`${monthName(month)} in total`}
            facts={[
              {
                label: seesAll ? 'All tools together' : 'Your tools together',
                value: usage.total.uses > 0 ? usesWords(usage.total.uses) : null,
                note: changeWords({ ...usage.total, month, isRunning: month === latest }),
                missing: `Hidden, because fewer than ${usage.minPeople} people used each tool.`,
              },
              ...(seesAll
                ? [
                    {
                      label: 'People who used at least one tool',
                      value: usage.people && reachedWords(usage.people),
                      note: 'Through an AI app or in the browser.',
                      missing: 'Too few people, or not counted yet in this month.',
                    },
                  ]
                : []),
            ]}
          />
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
            <WhyNoNames minPeople={usage.minPeople} />
          </div>
        </>
      )}
      {seesAll && (
        <ButtonLink href="/report" className="justify-self-start">
          See the last three months on one page
        </ButtonLink>
      )}
    </Page>
  );
}

type Change = { uses: number; before: number; month: string; isRunning: boolean };

function changeWords({ uses, before, month, isRunning }: Change) {
  const earlier = monthName(monthBefore(month, 1));
  if (before === 0) return `Nothing to compare with in ${earlier}.`;
  if (isRunning) return `So far. ${earlier} had ${usesWords(before)} in the whole month.`;
  const percent = Math.round(((uses - before) / before) * 100);
  if (percent === 0) return `About the same as in ${earlier}.`;
  return `${Math.abs(percent)}% ${percent > 0 ? 'more' : 'less'} than in ${earlier}, which had ${usesWords(before)}.`;
}
