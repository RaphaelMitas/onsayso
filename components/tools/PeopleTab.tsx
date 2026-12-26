'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Level, Subject } from '@/convex/lib/access';
import { peopleWords } from '@/convex/lib/describe';
import { dayMonth, joinWords } from '@/lib/words';
import type { AccessChange } from '../access/ReviewChanges';
import { ReviewChanges } from '../access/ReviewChanges';
import { Button, IconButton } from '../ui/Button';
import { Segmented } from '../ui/Choices';
import { Dialog } from '../ui/Dialog';
import { Select } from '../ui/Fields';
import { CloseIcon, PlusIcon } from '../ui/icons';
import { GroupMark, PersonMark, SubjectMark } from '../ui/marks';
import { RowsLoading, Section } from '../ui/Page';
import { Picker } from '../ui/Picker';
import { Empty, Row, Rows } from '../ui/Rows';
import type { ToolDetails } from './WhyChain';

export function PeopleTab({ tool }: { tool: ToolDetails }) {
  const access = useQuery(api.tools.whoCanUse, { toolId: tool.id });
  const [changes, setChanges] = useState<AccessChange[]>([]);
  const [adding, setAdding] = useState(false);
  if (!access) return <RowsLoading />;

  const propose = (subject: Subject, subjectName: string, level: Level | null) => {
    setAdding(false);
    setChanges([{ tool, subject, subjectName, level }]);
  };
  const names = access.rows.map(({ subject, name }) => {
    if (subject.type === 'everyone') return 'everyone in the company';
    return subject.type === 'group' ? `everyone in ${name}` : name;
  });

  return (
    <Section
      title="Who can use it"
      note={
        tool.status !== 'active'
          ? 'Nobody can use this until it is on. The list below applies as soon as it is.'
          : names.length > 0
            ? `${peopleWords(access.total)} can use this: ${joinWords(names)}.`
            : 'Nobody can use this yet.'
      }
      aside={
        tool.status === 'active' && (
          <Button onClick={() => setAdding(true)}>
            <PlusIcon className="size-4" />
            Open for someone
          </Button>
        )
      }
    >
      {access.rows.length === 0 ? (
        <Empty>Open it for a person{tool.allowGroups ? ', a group or everyone' : ''}, or wait for requests.</Empty>
      ) : (
        <Rows>
          {access.rows.map(({ grantId, subject, name, size, level, openedBy, openedAt, selfApproved }) => (
            <Row
              key={grantId}
              mark={<SubjectMark type={subject.type} name={name} />}
              title={name}
              meta={`${subject.type === 'person' ? '' : `${peopleWords(size)}. `}Opened by ${subject.type === 'person' && selfApproved ? 'themselves' : openedBy}${selfApproved ? ', as the only admin,' : ''} on ${dayMonth(openedAt)}`}
              stacked
              aside={
                <>
                  <Select<Level>
                    label={`What ${name} can do`}
                    value={changes.find((change) => change.subject === subject)?.level ?? level}
                    onChange={(next) => propose(subject, name, next)}
                    options={[
                      { value: 'look', label: 'Look up' },
                      { value: 'change', label: 'Look up and change' },
                    ]}
                  />
                  <IconButton label={`Close for ${name}`} onClick={() => propose(subject, name, null)}>
                    <CloseIcon className="size-4" />
                  </IconButton>
                </>
              }
            />
          ))}
        </Rows>
      )}
      {adding && <AddDialog tool={tool} onPick={propose} onClose={() => setAdding(false)} />}
      {changes.length > 0 && (
        <ReviewChanges changes={changes} onSaved={() => setChanges([])} onClose={() => setChanges([])} />
      )}
    </Section>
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
  const matches = (name: string) => name.toLowerCase().includes(text.trim().toLowerCase());

  const everyone = {
    key: 'everyone',
    mark: <GroupMark />,
    name: 'Everyone',
    meta: 'The whole company',
    onPick: () => onPick({ type: 'everyone' }, 'Everyone', level),
  };
  const options = people && [
    ...(tool.allowGroups && matches('Everyone') ? [everyone] : []),
    ...(groups ?? [])
      .filter((group) => matches(group.name))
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
      meta: person.team ?? person.email,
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
        empty="Nobody found."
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
