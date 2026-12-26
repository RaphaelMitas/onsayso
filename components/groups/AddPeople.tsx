'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { peopleWords } from '@/convex/lib/describe';
import { matches } from '@/convex/lib/matching';
import { useRun } from '@/lib/useRun';
import { firstName, joinWords } from '@/lib/words';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { GroupMark } from '../ui/marks';
import { notify } from '../ui/Notice';
import type { PickedPerson } from '../ui/PersonPicker';
import { PeoplePicker } from '../ui/PersonPicker';
import { Picker } from '../ui/Picker';
import { JoinPreview } from './JoinPreview';

export type GroupDetails = NonNullable<FunctionReturnType<typeof api.groups.get>>;
type AddProps = { group: GroupDetails; onClose: () => void };

export function AddPeople({ group, onClose }: AddProps) {
  const add = useMutation(api.groups.addMembers);
  const { run, ...state } = useRun();
  const [people, setPeople] = useState<PickedPerson[]>([]);
  const who = people.length === 1 ? firstName(people[0].name) : peopleWords(people.length);
  const confirm = () =>
    run(async () => {
      await add({ groupId: group.id, personIds: people.map(({ id }) => id) });
      notify(`${who} ${people.length === 1 ? 'is' : 'are'} in ${group.name}`);
    });
  return (
    <ConfirmDialog
      title={`Add people to ${group.name}`}
      confirm={people.length === 0 ? 'Add' : `Add ${who}`}
      disabled={people.length === 0}
      onConfirm={confirm}
      onClose={onClose}
      {...state}
    >
      <PeoplePicker
        label="Find by name, email or team"
        except={group.members.filter((member) => member.isDirect).map((member) => member.id)}
        value={people}
        onChange={setPeople}
      />
      {people.length > 0 && <JoinPreview groupId={group.id} people={people} />}
    </ConfirmDialog>
  );
}

export function AddDirectoryGroup({ group, onClose }: AddProps) {
  const groups = useQuery(api.groups.list);
  const include = useMutation(api.groups.includeGroup);
  const { run, ...state } = useRun();
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<{ id: GroupDetails['id']; name: string; size: number } | null>(null);
  const taken = group.included.map((inner) => inner.id);

  if (!picked) {
    return (
      <Dialog title={`Add a whole group to ${group.name}`} onClose={onClose}>
        <Picker
          label="Find a group from the directory"
          text={text}
          onText={setText}
          empty="No other group found."
          options={groups
            ?.filter((candidate) => candidate.source === 'directory' && !taken.includes(candidate.id))
            .filter((candidate) => matches(text, candidate.name))
            .map((candidate) => ({
              key: candidate.id,
              mark: <GroupMark />,
              name: candidate.name,
              meta: peopleWords(candidate.size),
              onPick: () => setPicked(candidate),
            }))}
        />
      </Dialog>
    );
  }
  const confirm = () =>
    run(async () => {
      await include({ groupId: group.id, includedId: picked.id, include: true });
      notify(`${picked.name} is in ${group.name}`);
    });
  return (
    <ConfirmDialog
      title={`Add everyone in ${picked.name}?`}
      mark={<GroupMark />}
      confirm={`Add ${peopleWords(picked.size)}`}
      onConfirm={confirm}
      onClose={onClose}
      {...state}
    >
      <p>
        {group.tools.length > 0
          ? `They get what ${group.name} opens: ${joinWords(group.tools.map((tool) => tool.name))}. The owners of these tools will be told.`
          : `${group.name} opens nothing right now, so nothing changes for them yet.`}
      </p>
      <p className="text-soft">
        Whoever joins {picked.name} in the company directory later is in {group.name} too. Whoever leaves is out again.
      </p>
    </ConfirmDialog>
  );
}
