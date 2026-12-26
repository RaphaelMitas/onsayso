'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useViewer } from '@/components/shell/viewer';
import { Button } from '@/components/ui/Button';
import { Choices } from '@/components/ui/Choices';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { SearchField, TextField } from '@/components/ui/Fields';
import { NextIcon, PlusIcon } from '@/components/ui/icons';
import { Paged } from '@/components/ui/LongList';
import { GroupMark } from '@/components/ui/marks';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { Empty, Row, Rows, Tag } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';
import { peopleWords } from '@/convex/lib/describe';
import { matches } from '@/convex/lib/matching';
import { useInAddress } from '@/lib/useInAddress';
import { useRun } from '@/lib/useRun';
import { firstName, joinWords } from '@/lib/words';

type Group = FunctionReturnType<typeof api.groups.list>[number] & { found: string[] };

export default function GroupsPage() {
  const [text, setText] = useState('');
  const [creating, setCreating] = useInAddress('do', 'new');
  const all = useQuery(api.groups.list);
  const holding = useQuery(api.groups.holding, text.trim() ? { text } : 'skip') ?? [];
  if (!all) return <PageLoading title="Groups" />;
  const groups = all
    .map((group) => ({ ...group, found: holding.find(({ groupId }) => groupId === group.id)?.names ?? [] }))
    .filter((group) => matches(text, group.name) || group.found.length > 0);
  const directory = groups.filter((group) => group.source === 'directory');
  const local = groups.filter((group) => group.source === 'local');
  return (
    <Page
      title="Groups"
      intro="A tool can be opened for a whole group. Whoever joins later gets the group’s tools too."
      actions={
        <Button onClick={() => setCreating(true)}>
          <PlusIcon className="size-4" />
          New group
        </Button>
      }
    >
      <SearchField label="Find a group, or a person in one" value={text} onValueChange={setText} />
      {text.trim() && groups.length === 0 && <Empty>Nothing matches “{text.trim()}”.</Empty>}
      {(local.length > 0 || !text.trim()) && (
        <Section title="Made here" note="Anyone can make one. The person who runs it decides who is in it.">
          {local.length > 0 ? (
            <GroupRows key={text} label="Groups made here" groups={local} />
          ) : (
            <Empty>Nobody has made a group yet.</Empty>
          )}
        </Section>
      )}
      {(directory.length > 0 || !text.trim()) && (
        <Section title="From the company directory" note="These follow the directory. Who is in them changes there.">
          {directory.length > 0 ? (
            <GroupRows key={text} label="Groups from the directory" groups={directory} />
          ) : (
            <Empty>No directory is connected, or it has no groups.</Empty>
          )}
        </Section>
      )}
      {creating && <NewGroup onClose={() => setCreating(false)} />}
    </Page>
  );
}

function GroupRows({ label, groups }: { label: string; groups: Group[] }) {
  const { me } = useViewer();
  return (
    <Paged label={`Pages of ${label.toLowerCase()}`} items={groups}>
      {(shown) => (
        <Rows label={label}>
          {shown.map((group) => (
            <Row
              key={group.id}
              href={`/groups/${group.id}`}
              mark={<GroupMark />}
              title={group.name}
              tag={group.isMember && <Tag>You are in it</Tag>}
              meta={[
                peopleWords(group.size),
                group.manager && `run by ${group.manager === me.name ? 'you' : firstName(group.manager)}`,
                group.found.length > 0 && `with ${joinWords(group.found)}`,
              ]
                .filter(Boolean)
                .join(', ')}
              aside={<NextIcon className="size-4 text-soft" />}
            />
          ))}
        </Rows>
      )}
    </Paged>
  );
}

function NewGroup({ onClose }: { onClose: () => void }) {
  const { me } = useViewer();
  const create = useMutation(api.groups.create);
  const { run, ...state } = useRun();
  const router = useRouter();
  const [name, setName] = useState('');
  const [place, setPlace] = useState<'in' | 'out'>(me.isAdmin ? 'out' : 'in');
  return (
    <ConfirmDialog
      title="New group"
      confirm="Create group"
      disabled={!name.trim()}
      onConfirm={() => void run(async () => router.push(`/groups/${await create({ name, isIn: place === 'in' })}`))}
      onClose={onClose}
      {...state}
    >
      <TextField
        label="Name"
        hint="Something everyone recognises, for example Night shift."
        value={name}
        onValueChange={setName}
        maxLength={60}
        required
      />
      <Choices<'in' | 'out'>
        legend="Are you in it too?"
        value={place}
        onChange={setPlace}
        options={[
          { value: 'out', label: 'No, I only run it' },
          { value: 'in', label: 'Yes, I get what it opens too' },
        ]}
      />
      <p className="text-soft">You decide who is in it. The group opens nothing until the owner of a tool agrees.</p>
    </ConfirmDialog>
  );
}
