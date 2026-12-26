'use client';

import { useMutation } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { useRun } from '@/lib/useRun';
import { firstName } from '@/lib/words';
import type { PickedGroup } from '../groups/GroupPicker';
import { GroupPicker } from '../groups/GroupPicker';
import { JoinPreview } from '../groups/JoinPreview';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { GroupMark } from '../ui/marks';
import { notify } from '../ui/Notice';
import type { PickedPerson } from '../ui/PersonPicker';

type AddToGroupProps = { person: PickedPerson; isIn: Id<'groups'>[]; onClose: () => void };

export function AddToGroup({ person, isIn, onClose }: AddToGroupProps) {
  const [picked, setPicked] = useState<PickedGroup | null>(null);
  if (picked) return <ConfirmGroup person={person} group={picked} onClose={onClose} />;
  return (
    <Dialog title={`Add ${firstName(person.name)} to a group`} onClose={onClose}>
      <GroupPicker source="local" except={isIn} onPick={setPicked} />
      <p className="text-soft">Groups from the company directory change there, so they are not in this list.</p>
    </Dialog>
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
