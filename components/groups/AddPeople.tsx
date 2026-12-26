'use client';

import { useConvex, useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import type { ClipboardEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { peopleWords } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { firstName, joinWords } from '@/lib/words';
import { readPeople } from '../access/readPeople';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { GroupMark } from '../ui/marks';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import type { PickedPerson } from '../ui/PersonPicker';
import { PeoplePicker } from '../ui/PersonPicker';
import type { PickedGroup } from './GroupPicker';
import { GroupPicker } from './GroupPicker';
import { JoinPreview } from './JoinPreview';

export type GroupDetails = NonNullable<FunctionReturnType<typeof api.groups.get>>;
function usePastedPeople(onFound: (people: PickedPerson[]) => void) {
  const convex = useConvex();
  const { run, problem } = useRun();
  const [missing, setMissing] = useState<string[]>([]);
  const paste = (event: ClipboardEvent) => {
    const { people, unclear } = readPeople(event.clipboardData.getData('text'));
    const entries = [...people.map(({ email }) => email), ...unclear];
    if (entries.length < 2) return;
    event.preventDefault();
    void run(async () => {
      const found = await convex.query(api.people.fromList, { entries });
      setMissing(found.missing);
      onFound(found.people);
    });
  };
  return { missing, problem, paste };
}

type AddProps = { group: GroupDetails; onClose: () => void };

export function AddPeople({ group, onClose }: AddProps) {
  const add = useMutation(api.groups.addMembers);
  const { run, ...state } = useRun();
  const [people, setPeople] = useState<PickedPerson[]>([]);
  const { missing, paste, problem } = usePastedPeople((pasted) => {
    const taken = new Set([...group.members.filter(({ isDirect }) => isDirect), ...people].map(({ id }) => id));
    setPeople([...people, ...pasted.filter(({ id }) => !taken.has(id))]);
  });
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
      <div onPaste={paste} className="grid gap-2">
        <PeoplePicker
          label="Find by name, email or team"
          except={group.members.filter((member) => member.isDirect).map((member) => member.id)}
          value={people}
          onChange={setPeople}
        />
        <Problem>{problem}</Problem>
        <p role="status" className="text-soft">
          {missing.length > 0
            ? `Not found here: ${joinWords(missing)}. An admin can invite them under Access.`
            : 'You can also paste a list of names or emails into the search.'}
        </p>
      </div>
      {people.length > 0 && <JoinPreview groupId={group.id} people={people} />}
    </ConfirmDialog>
  );
}

export function AddDirectoryGroup({ group, onClose }: AddProps) {
  const include = useMutation(api.groups.includeGroup);
  const { run, ...state } = useRun();
  const [picked, setPicked] = useState<PickedGroup | null>(null);

  if (!picked) {
    return (
      <Dialog title={`Add a whole group to ${group.name}`} onClose={onClose}>
        <GroupPicker source="directory" except={group.included.map(({ id }) => id)} onPick={setPicked} />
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
