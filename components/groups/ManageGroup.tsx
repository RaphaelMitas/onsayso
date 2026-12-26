'use client';

import { useMutation } from 'convex/react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { peopleWords } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { firstName, joinWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { TextField } from '../ui/Fields';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';
import type { PickedPerson } from '../ui/PersonPicker';
import { PersonPicker } from '../ui/PersonPicker';
import { Row, Rows } from '../ui/Rows';
import type { GroupDetails } from './AddPeople';

type ManageProps = { group: GroupDetails; onClose: () => void };

export function ManageGroup({ group }: { group: GroupDetails }) {
  const [open, setOpen] = useState<'rename' | 'hand' | 'remove' | null>(null);
  const close = () => setOpen(null);
  return (
    <Section title="Manage this group">
      <Rows>
        <Row title="Name" meta={group.name} aside={<Button onClick={() => setOpen('rename')}>Rename</Button>} />
        <Row
          title="Who runs it"
          meta={`${group.manager?.name ?? 'Nobody'} decides who is in it.`}
          aside={<Button onClick={() => setOpen('hand')}>Hand over</Button>}
        />
        <Row
          title="Remove the group"
          meta="Everyone in it loses what they only have through it."
          aside={
            <Button look="danger" onClick={() => setOpen('remove')}>
              Remove
            </Button>
          }
        />
      </Rows>
      {open === 'rename' && <Rename group={group} onClose={close} />}
      {open === 'hand' && <HandOver group={group} onClose={close} />}
      {open === 'remove' && <RemoveGroup group={group} onClose={close} />}
    </Section>
  );
}

function Rename({ group, onClose }: ManageProps) {
  const update = useMutation(api.groups.update);
  const { run, ...state } = useRun();
  const [name, setName] = useState(group.name);
  const save = () =>
    run(async () => {
      await update({ groupId: group.id, name });
      notify('Renamed');
      onClose();
    });
  return (
    <ConfirmDialog
      title={`Rename ${group.name}`}
      confirm="Rename"
      disabled={!name.trim() || name === group.name}
      onConfirm={() => void save()}
      onClose={onClose}
      {...state}
    >
      <TextField label="Name" value={name} onValueChange={setName} maxLength={60} required />
    </ConfirmDialog>
  );
}

function HandOver({ group, onClose }: ManageProps) {
  const update = useMutation(api.groups.update);
  const { run, problem } = useRun();
  const hand = ({ id: managerId, name }: PickedPerson) =>
    void run(async () => {
      await update({ groupId: group.id, managerId });
      notify(`${firstName(name)} runs ${group.name} now`);
      onClose();
    });
  return (
    <Dialog title={`Who should run ${group.name}?`} onClose={onClose}>
      <p className="text-soft">This person decides who is in it, and does not have to be in it. Who is in it stays.</p>
      <PersonPicker
        label="Find by name, email or team"
        except={group.manager ? [group.manager.id] : []}
        onPick={hand}
      />
      <Problem>{problem}</Problem>
    </Dialog>
  );
}

function RemoveGroup({ group, onClose }: ManageProps) {
  const remove = useMutation(api.groups.remove);
  const { run, ...state } = useRun();
  const router = useRouter();
  const confirm = () =>
    run(async () => {
      await remove({ groupId: group.id });
      notify(`${group.name} is removed`);
      router.push('/groups');
    });
  return (
    <ConfirmDialog
      title={`Remove ${group.name}?`}
      confirm="Remove group"
      danger
      onConfirm={() => void confirm()}
      onClose={onClose}
      {...state}
    >
      <p>
        {group.tools.length > 0
          ? `${peopleWords(group.members.length)} lose ${joinWords(group.tools.map((tool) => tool.name))}, unless they have it another way.`
          : 'The group opens nothing, so nobody loses a tool.'}{' '}
        This can’t be undone.
      </p>
    </ConfirmDialog>
  );
}
