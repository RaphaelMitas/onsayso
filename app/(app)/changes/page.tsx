'use client';

import { useConvex, useQuery } from 'convex/react';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ChangeList } from '@/components/activity/ChangeList';
import { topics, topicWords } from '@/components/activity/topicWords';
import { RetentionNote } from '@/components/settings/Retention';
import { useViewer } from '@/components/shell/viewer';
import { Button } from '@/components/ui/Button';
import { DateRange } from '@/components/ui/DateRange';
import { Dialog } from '@/components/ui/Dialog';
import { SearchField, Select } from '@/components/ui/Fields';
import { Problem } from '@/components/ui/Message';
import { Missing, Page, RowsLoading } from '@/components/ui/Page';
import { Pager } from '@/components/ui/Pager';
import type { PickedPerson } from '@/components/ui/PersonPicker';
import { PersonPicker } from '@/components/ui/PersonPicker';
import { Empty } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import type { Topic } from '@/convex/lib/topics';
import { downloadCsv } from '@/lib/downloadCsv';
import type { Days } from '@/lib/dates';
import { dayOf, lastDays, momentOf, timesOf } from '@/lib/dates';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { useLatest } from '@/lib/useLatest';

const ALL = 'all';
const DEFAULT_DAYS = 30;
const periods = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: '365', label: 'Last year' },
  { value: 'own', label: 'Choose days' },
];

export default function ChangesPage() {
  const { me } = useViewer();
  if (!me.isAdmin) {
    return <Missing title="Only admins can open this page">Owners find the history of their tool on its page.</Missing>;
  }
  return <Changes />;
}

function Changes() {
  const params = useSearchParams();
  const now = useNow();
  const convex = useConvex();
  const tools = useQuery(api.tools.home);
  const { run, pending, problem } = useRun();
  const [words, setWords] = useState('');
  const [period, setPeriod] = useState(
    periods.find(({ value }) => value === params.get('days'))?.value ?? String(DEFAULT_DAYS),
  );
  const [own, setOwn] = useState<Days | null>(null);
  const [slug, setSlug] = useState(params.get('tool') ?? ALL);
  const [kind, setKind] = useState<Topic | typeof ALL>(topics.find((topic) => topic === params.get('kind')) ?? ALL);
  const [person, setPerson] = useState<PickedPerson | null>(null);
  const [picking, setPicking] = useState(false);
  const [page, setPage] = useState(1);
  const days = period === 'own' ? (own ?? lastDays(DEFAULT_DAYS, now)) : lastDays(Number(period), now);
  const filter = {
    ...timesOf(days),
    words,
    toolId: tools?.find((tool) => tool.slug === slug)?.id,
    personId: person?.id,
    topic: kind === ALL ? undefined : kind,
  };
  const isReady = slug === ALL || tools !== undefined;
  const found = useLatest(useQuery(api.changes.list, isReady ? { ...filter, page } : 'skip'));

  const narrow =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setPage(1);
    };
  const download = () =>
    void run(async () => {
      const { rows } = await convex.query(api.changes.list, { ...filter, page: 'all' });
      downloadCsv(`changes-${dayOf(filter.from)}-to-${dayOf(filter.to - 1)}.csv`, [
        ['When', 'Who', 'Change', 'About', 'Tool', 'Group'],
        ...rows.map(({ at, actor, detail, person: about, tool, group }) => [
          momentOf(at),
          actor ?? 'The app',
          detail,
          about ?? '',
          tool?.name ?? '',
          group ?? '',
        ]),
      ]);
    });

  return (
    <Page
      title="Changes"
      intro="Every change to access, tools, groups and settings, and who made it. Not what people did with a tool."
      actions={
        <Button pending={pending} disabled={!found?.total} onClick={download}>
          Download as CSV
        </Button>
      }
    >
      <RetentionNote />
      <div className="grid gap-4">
        <div className="grid gap-2">
          <SearchField label="Search in changes" value={words} onValueChange={narrow(setWords)} />
          <div className="flex flex-wrap items-end gap-2">
            <Select label="When" value={period} options={periods} onChange={narrow(setPeriod)} />
            <Select<Topic | typeof ALL>
              label="Kind of change"
              value={kind}
              options={[
                { value: ALL, label: 'All kinds' },
                ...topics.map((topic) => ({ value: topic, label: topicWords[topic] })),
              ]}
              onChange={narrow(setKind)}
            />
            <Select
              label="Tool"
              value={slug}
              options={[
                { value: ALL, label: 'All tools' },
                ...(tools ?? []).map((tool) => ({ value: tool.slug, label: tool.name })),
              ]}
              onChange={narrow(setSlug)}
            />
            <Button aria-haspopup="dialog" className="min-h-9" onClick={() => setPicking(true)}>
              {person ? person.name : 'Everyone'}
            </Button>
            {person && (
              <Button look="quiet" onClick={() => narrow(setPerson)(null)}>
                Show everyone
              </Button>
            )}
          </div>
          {period === 'own' && (
            <DateRange
              label="From the first to the last day"
              value={days}
              latest={dayOf(now)}
              onChange={narrow(setOwn)}
            />
          )}
          <Problem>{problem}</Problem>
        </div>
        <p role="status" className="text-soft">
          {found && plural(found.total, 'change', 'changes')}
          {found?.isCut && '. This is not everything. Choose fewer days to see older ones.'}
        </p>
        {!found && <RowsLoading />}
        {found?.total === 0 && <Empty>Nothing fits. Try more days or fewer words.</Empty>}
        {found && found.total > 0 && <ChangeList changes={found.rows} />}
        {found && <Pager label="Pages of changes" page={page} pages={found.pages} onChange={setPage} />}
      </div>
      {picking && (
        <Dialog title="Whose changes?" onClose={() => setPicking(false)}>
          <p className="text-soft">What this person changed, and what was changed for them.</p>
          <PersonPicker
            label="Find a person"
            withPaused
            onPick={(next) => {
              narrow(setPerson)(next);
              setPicking(false);
            }}
          />
        </Dialog>
      )}
    </Page>
  );
}
