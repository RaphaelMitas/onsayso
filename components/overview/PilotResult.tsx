import type { FunctionReturnType } from 'convex/server';
import type { ReactNode } from 'react';
import type { api } from '@/convex/_generated/api';
import { peopleWords, plural } from '@/convex/lib/describe';
import { useViewer } from '../shell/viewer';
import { Facts } from '../ui/Facts';
import { Page, Section } from '../ui/Page';
import { PrintButton } from '../ui/PrintButton';
import { fullDate, joinWords } from '@/lib/words';
import { PilotChanges, PilotNumbers } from './PilotNumbers';

type Running = NonNullable<FunctionReturnType<typeof api.pilots.running>>;
type Finished = NonNullable<FunctionReturnType<typeof api.pilots.finished>>;

type PilotResultProps = {
  pilot: Omit<Running, 'isOver' | 'wouldClose'> | Finished;
  endedAt?: number;
  title: string;
  children: ReactNode;
};

export function PilotResult({ pilot, endedAt, title, children }: PilotResultProps) {
  const { company } = useViewer();
  const { groupName, people, tools, startedAt, days, joined, answered, before, changes } = pilot;
  return (
    <Page
      title={title}
      focusTitle
      back={{ href: '/overview', label: 'This week' }}
      intro={`${company.name}. Numbers without names, only for these tools and this group.`}
      actions={<PrintButton />}
    >
      <div className="grid gap-8 print:gap-5">
        <Facts
          facts={[
            { label: 'Group', value: `${groupName}, ${peopleWords(people)}` },
            { label: tools.length === 1 ? 'Tool' : 'Tools', value: joinWords(tools.map(({ name }) => name)) },
            {
              label: 'Time',
              value: `${fullDate(startedAt)} to ${endedAt ? fullDate(endedAt) : 'today'}, ${plural(days, 'day', 'days')}`,
            },
          ]}
        />
        <PilotNumbers joined={joined} answered={answered} before={before} />
        <PilotChanges changes={changes} />
        <Section title="The decision">{children}</Section>
      </div>
    </Page>
  );
}
