'use client';

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import { useConvex, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Level, Subject } from '@/convex/lib/access';
import { peopleWords } from '@/convex/lib/describe';
import { matches } from '@/convex/lib/matching';
import { dayOf } from '@/lib/dates';
import { downloadCsv } from '@/lib/downloadCsv';
import { useRun } from '@/lib/useRun';
import { dayMonth, joinWords, levelLabel } from '@/lib/words';
import type { AccessChange } from '../access/ReviewChanges';
import { ReviewChanges } from '../access/ReviewChanges';
import { useViewer } from '../shell/viewer';
import { Button, buttonClass, IconButton } from '../ui/Button';
import { Segmented } from '../ui/Choices';
import { Dialog } from '../ui/Dialog';
import { Select } from '../ui/Fields';
import { ChevronIcon, CloseIcon, PlusIcon } from '../ui/icons';
import { LongList } from '../ui/LongList';
import { GroupMark, PersonMark, SubjectMark } from '../ui/marks';
import { Problem } from '../ui/Message';
import { RowsLoading, Section } from '../ui/Page';
import { Picker } from '../ui/Picker';
import { Empty, Row, Rows } from '../ui/Rows';
import { CheckPerson } from './CheckPerson';
import { onceMeta, onceWords } from './onceWords';
import type { ToolDetails } from './WhyChain';

type WhoCanUse = FunctionReturnType<typeof api.tools.whoCanUse>;
type AccessRow = WhoCanUse['rows'][number];

function countWords({ change, look }: WhoCanUse['counts']) {
  if (change + look === 0) return 'Nobody can use this yet.';
  const parts = [
    ...(change > 0 ? [`${change} can change things`] : []),
    ...(look > 0 ? [`${look} can ${change > 0 ? 'only ' : ''}look things up`] : []),
  ];
  return `${joinWords(parts)}.`;
}

function openedWords({ subject, size, openedBy, openedAt, selfApproved }: AccessRow) {
  const isPerson = subject.type === 'person';
  const by = isPerson && selfApproved ? 'themselves, as the only admin,' : openedBy;
  const too = !isPerson && selfApproved ? ', who got it too' : '';
  return `${isPerson ? '' : `${peopleWords(size)}. `}Opened by ${by}${too} on ${dayMonth(openedAt)}`;
}

export function PeopleTab({ tool }: { tool: ToolDetails }) {
  const { me } = useViewer();
  const access = useQuery(api.tools.whoCanUse, { toolId: tool.id });
  const [changes, setChanges] = useState<AccessChange[]>([]);
  const [open, setOpen] = useState<'add' | 'check' | null>(null);
  if (!access) return <RowsLoading />;

  const propose = (subject: Subject, subjectName: string, level: Level | null) => {
    setOpen(null);
    setChanges([{ tool, subject, subjectName, level }]);
  };
  const pageOf = ({ subject }: AccessRow) => {
    if (subject.type === 'group') return `/groups/${subject.id}`;
    return me.isAdmin ? `/access?who=${subject.type === 'person' ? subject.id : 'everyone'}` : undefined;
  };

  return (
    <Section
      title="Who can use it"
      note={
        tool.status === 'active'
          ? countWords(access.counts)
          : 'Nobody can use this until it is on. The list below applies as soon as it is.'
      }
      aside={
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setOpen('check')}>Check a person</Button>
          {tool.status === 'active' && (
            <Button onClick={() => setOpen('add')}>
              <PlusIcon className="size-4" />
              Open for someone
            </Button>
          )}
        </div>
      }
    >
      {access.rows.length === 0 ? (
        <Empty>Open it for a person{tool.allowGroups ? ', a group or everyone' : ''}, or wait for requests.</Empty>
      ) : (
        <div className="grid gap-3">
          <LongList
            label="Pages of people and groups"
            search="Search people and groups"
            items={access.rows}
            read={({ name }) => name}
          >
            {(shown) => (
              <Rows>
                {shown.map((row) => (
                  <Row
                    key={row.grantId}
                    href={pageOf(row)}
                    mark={<SubjectMark type={row.subject.type} name={row.name} />}
                    title={row.name}
                    meta={
                      <>
                        {openedWords(row)}
                        {row.asked && (
                          <span className="block">
                            {row.subject.type === 'person' ? 'Asked for it: ' : `${row.asked.person} asked for it: `}“
                            {row.asked.reason}”
                          </span>
                        )}
                      </>
                    }
                    stacked
                    aside={
                      <>
                        <Select<Level>
                          label={`What ${row.name} can do`}
                          value={changes.find((change) => change.subject === row.subject)?.level ?? row.level}
                          onChange={(next) => propose(row.subject, row.name, next)}
                          options={[
                            { value: 'look', label: 'Look up' },
                            { value: 'change', label: 'Look up and change' },
                          ]}
                        />
                        <IconButton
                          label={`Close for ${row.name}`}
                          onClick={() => propose(row.subject, row.name, null)}
                        >
                          <CloseIcon className="size-4" />
                        </IconButton>
                      </>
                    }
                  >
                    {row.subject.type !== 'person' && row.size > 0 && <WhoIsBehind row={row} />}
                  </Row>
                ))}
              </Rows>
            )}
          </LongList>
          {tool.status === 'active' && <DownloadList tool={tool} />}
        </div>
      )}
      {access.once.length > 0 && (
        <div className="mt-6">
          <Rows label="Allowed once">
            {access.once.map(({ requestId, person, ...pass }) => (
              <Row
                key={requestId}
                href={`/requests/${requestId}`}
                mark={<PersonMark name={person.name} />}
                title={onceWords(person.name, pass)}
                meta={onceMeta(pass)}
              />
            ))}
          </Rows>
        </div>
      )}
      {open === 'add' && <AddDialog tool={tool} onPick={propose} onClose={() => setOpen(null)} />}
      {open === 'check' && (
        <CheckPerson
          tool={tool}
          onOpen={(subject, name) => propose(subject, name, 'look')}
          onClose={() => setOpen(null)}
        />
      )}
      {changes.length > 0 && (
        <ReviewChanges changes={changes} onSaved={() => setChanges([])} onClose={() => setChanges([])} />
      )}
    </Section>
  );
}

function WhoIsBehind({ row }: { row: AccessRow }) {
  return (
    <Collapsible className="relative mt-1.5 pl-11.5">
      <CollapsibleTrigger className={buttonClass('quiet', 'group -ml-3 text-soft')}>
        Show the {peopleWords(row.size)}
        <span className="sr-only"> behind {row.name}</span>
        <ChevronIcon className="size-3.5 transition-transform group-data-open:rotate-180" />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <Names grantId={row.grantId} />
      </CollapsiblePanel>
    </Collapsible>
  );
}

function Names({ grantId }: Pick<AccessRow, 'grantId'>) {
  const { me } = useViewer();
  const people = useQuery(api.access.through, { grantId });
  if (!people) return <RowsLoading count={1} />;
  return (
    <div className="pt-1 pb-2">
      <LongList
        label="Pages of names"
        search="Search these people"
        items={people}
        size={30}
        read={({ name, email, team }) => `${name} ${email} ${team ?? ''}`}
      >
        {(shown) => (
          <ul aria-label="Names" className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {shown.map(({ id, name, team }) => (
              <li key={id} className="truncate">
                {me.isAdmin ? (
                  <Link href={`/access?who=${id}`} className="font-medium underline underline-offset-3">
                    {name}
                  </Link>
                ) : (
                  <span className="font-medium">{name}</span>
                )}
                {team && <span className="text-soft">, {team}</span>}
              </li>
            ))}
          </ul>
        )}
      </LongList>
    </div>
  );
}

function DownloadList({ tool }: { tool: ToolDetails }) {
  const convex = useConvex();
  const { run, pending, problem } = useRun();
  const download = () =>
    run(async () => {
      const rows = await convex.query(api.access.everyPath, { toolId: tool.id });
      downloadCsv(`${tool.slug}-access-${dayOf(Date.now())}.csv`, [
        ['Person', 'Email', 'Team', 'Can', 'Through', 'Since'],
        ...rows.map(({ name, email, team, level, through, since }) => [
          name,
          email,
          team ?? '',
          levelLabel[level],
          through ?? 'Opened personally',
          dayOf(since),
        ]),
      ]);
    });
  return (
    <div className="grid justify-items-start gap-2">
      <Button pending={pending} onClick={() => void download()}>
        Download as a table (CSV)
      </Button>
      <Problem>{problem}</Problem>
    </div>
  );
}

type AddDialogProps = {
  tool: ToolDetails;
  onPick: (subject: Subject, name: string, level: Level) => void;
  onClose: () => void;
};

function AddDialog({ tool, onPick, onClose }: AddDialogProps) {
  const [text, setText] = useState('');
  const [level, setLevel] = useState<Level>('look');
  const people = useQuery(api.people.search, { text });
  const groups = useQuery(api.groups.list, tool.allowGroups ? {} : 'skip');

  const everyone = {
    key: 'everyone',
    mark: <GroupMark />,
    name: 'Everyone',
    meta: 'The whole company',
    onPick: () => onPick({ type: 'everyone' }, 'Everyone', level),
  };
  const options = people && [
    ...(tool.allowGroups && matches(text, 'Everyone') ? [everyone] : []),
    ...(groups ?? [])
      .filter((group) => matches(text, group.name))
      .map((group) => ({
        key: group.id,
        mark: <GroupMark />,
        name: group.name,
        meta: peopleWords(group.size),
        onPick: () => onPick({ type: 'group', id: group.id }, group.name, level),
      })),
    ...people.map((person) => ({
      key: person.id,
      mark: <PersonMark name={person.name} />,
      name: person.name,
      meta: [person.team, person.email].filter(Boolean).join(', '),
      onPick: () => onPick({ type: 'person', id: person.id }, person.name, level),
    })),
  ];

  return (
    <Dialog title={`Who should get ${tool.name}?`} onClose={onClose}>
      <Picker
        label={tool.allowGroups ? 'Find a person or group' : 'Find a person'}
        text={text}
        onText={setText}
        options={options}
        empty="Nobody found. Try a name, an email or a team."
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">They can</span>
        <Segmented<Level>
          label="What they can do"
          value={level}
          onChange={setLevel}
          options={[
            { value: 'look', label: 'Look up' },
            { value: 'change', label: 'Look up and change' },
          ]}
        />
      </div>
      {!tool.allowGroups && (
        <p className="text-soft">This tool can’t be opened for groups or everyone. Add each person by name.</p>
      )}
    </Dialog>
  );
}
