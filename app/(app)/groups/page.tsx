'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { useViewer } from '@/components/shell/viewer';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { TextField } from '@/components/ui/Fields';
import { NextIcon, PlusIcon } from '@/components/ui/icons';
import { GroupMark } from '@/components/ui/marks';
import { Problem } from '@/components/ui/Message';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { Empty, Row, Rows, Tag } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';
import { peopleWords } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { firstName } from '@/lib/words';

type Group = FunctionReturnType<typeof api.groups.list>[number];

export default function GroupsPage() {
  const groups = useQuery(api.groups.list);
  const [creating, setCreating] = useState(false);
  if (!groups) return <PageLoading title="Groups" />;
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
      <Section title="Made here" note="Anyone can make one. The person who runs it decides who is in it.">
        {local.length > 0 ? <GroupRows groups={local} /> : <Empty>Nobody has made a group yet.</Empty>}
      </Section>
      <Section title="From the company directory" note="These follow the directory. Who is in them changes there.">
        {directory.length > 0 ? (
          <GroupRows groups={directory} />
        ) : (
          <Empty>No directory is connected, or it has no groups.</Empty>
        )}
      </Section>
      {creating && <NewGroup onClose={() => setCreating(false)} />}
    </Page>
  );
}

function GroupRows({ groups }: { groups: Group[] }) {
  const { me } = useViewer();
  return (
    <Rows>
      {groups.map((group) => (
        <Row
          key={group.id}
          href={`/groups/${group.id}`}
          mark={<GroupMark />}
          title={group.name}
          tag={group.isMember && <Tag>You are in it</Tag>}
          meta={[
            peopleWords(group.size),
            group.manager && `run by ${group.manager === me.name ? 'you' : firstName(group.manager)}`,
          ]
            .filter(Boolean)
            .join(', ')}
          aside={<NextIcon className="size-4 text-soft" />}
        />
      ))}
    </Rows>
  );
}

function NewGroup({ onClose }: { onClose: () => void }) {
  const create = useMutation(api.groups.create);
  const { run, pending, problem } = useRun();
  const router = useRouter();
  const [name, setName] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => router.push(`/groups/${await create({ name })}`));
  };
  return (
    <Dialog title="New group" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <TextField
          label="Name"
          hint="Something everyone recognises, for example Refund crew."
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={60}
          required
        />
        <p className="text-soft">
          You run it and can add people right away. The group opens nothing until the owner of a tool agrees.
        </p>
        <Problem>{problem}</Problem>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" look="primary" pending={pending} disabled={!name.trim()}>
            Create group
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Dialog>
  );
}
