'use client';

import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { peopleWords } from '@/convex/lib/describe';
import { matches } from '@/convex/lib/matching';
import { useRun } from '@/lib/useRun';
import { firstName } from '@/lib/words';
import { JoinPreview } from '../groups/JoinPreview';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { GroupMark } from '../ui/marks';
import { notify } from '../ui/Notice';
import type { PickedPerson } from '../ui/PersonPicker';
import { Picker } from '../ui/Picker';

type PickedGroup = { id: Id<'groups'>; name: string };
type AddToGroupProps = { person: PickedPerson; isIn: Id<'groups'>[]; onClose: () => void };

export function AddToGroup({ person, isIn, onClose }: AddToGroupProps) {
  const [picked, setPicked] = useState<PickedGroup | null>(null);
  if (picked) return <ConfirmGroup person={person} group={picked} onClose={onClose} />;
  return (
    <Dialog title={`Add ${firstName(person.name)} to a group`} onClose={onClose}>
      <GroupPicker except={isIn} onPick={setPicked} />
      <p className="text-soft">Groups from the company directory change there, so they are not in this list.</p>
    </Dialog>
  );
}

type GroupPickerProps = {
  except?: Id<'groups'>[];
  picked?: Id<'groups'>[];
  onPick: (group: PickedGroup) => void;
};

export function GroupPicker({ except = [], picked = [], onPick }: GroupPickerProps) {
  const groups = useQuery(api.groups.list);
  const [text, setText] = useState('');
  return (
    <Picker
      label="Find a group"
      text={text}
      onText={setText}
      empty="No group found that can be changed here."
      options={groups
        ?.filter((group) => group.source === 'local' && !except.includes(group.id))
        .filter((group) => matches(text, group.name))
        .map((group) => ({
          key: group.id,
          mark: <GroupMark />,
          name: group.name,
          meta: peopleWords(group.size),
          isPicked: picked.includes(group.id),
          onPick: () => onPick(group),
        }))}
    />
  );
}

function ConfirmGroup({ person, group, onClose }: { person: PickedPerson; group: PickedGroup; onClose: () => void }) {
  const add = useMutation(api.groups.addMember);
  const { run, ...state } = useRun();
  const name = firstName(person.name);
  const confirm = () =>
    run(async () => {
      await add({ groupId: group.id, personId: person.id });
      notify(`${name} is in ${group.name}`);
    });
  return (
    <ConfirmDialog
      title={`Add ${name} to ${group.name}?`}
      mark={<GroupMark />}
      confirm={`Add ${name}`}
      onConfirm={confirm}
      onClose={onClose}
      {...state}
    >
      <JoinPreview groupId={group.id} people={[person]} />
    </ConfirmDialog>
  );
}
