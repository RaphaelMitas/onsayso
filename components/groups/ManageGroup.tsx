'use client';

import { useMutation } from 'convex/react';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { peopleWords } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { firstName, joinWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { TextField } from '../ui/Fields';
import { PersonMark } from '../ui/marks';
import { Problem } from '../ui/Message';
import { useNotify } from '../ui/Notice';
import { Section } from '../ui/Page';
import { Picker } from '../ui/Picker';
import { Row, Rows } from '../ui/Rows';
import type { GroupDetails } from './AddPerson';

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
  const { run, pending, problem } = useRun();
  const notify = useNotify();
  const [name, setName] = useState(group.name);
  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await update({ groupId: group.id, name });
      notify('Renamed');
      onClose();
    });
  };
  return (
    <Dialog title={`Rename ${group.name}`} onClose={onClose}>
      <form onSubmit={save} className="grid gap-4">
        <TextField
          label="Name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={60}
          required
        />
        <Problem>{problem}</Problem>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" look="primary" pending={pending} disabled={!name.trim() || name === group.name}>
            Rename
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Dialog>
  );
}

function HandOver({ group, onClose }: ManageProps) {
  const update = useMutation(api.groups.update);
  const { run, pending, problem } = useRun();
  const notify = useNotify();
  const [text, setText] = useState('');
  const hand = (managerId: GroupDetails['members'][number]['id'], name: string) =>
    void run(async () => {
      await update({ groupId: group.id, managerId });
      notify(`${firstName(name)} runs ${group.name} now`);
      onClose();
    });
  return (
    <Dialog title={`Who should run ${group.name}?`} onClose={onClose}>
      <p className="text-soft">Only people in the group can run it. You stay in the group.</p>
      <Picker
        label="Find someone in the group"
        text={text}
        onText={setText}
        empty="Nobody else is in the group. Add someone first."
        options={
          pending
            ? undefined
            : group.members
                .filter((member) => !member.isManager)
                .filter((member) => member.name.toLowerCase().includes(text.trim().toLowerCase()))
                .map((member) => ({
                  key: member.id,
                  mark: <PersonMark name={member.name} />,
                  name: member.name,
                  meta: member.team ?? member.email,
                  onPick: () => hand(member.id, member.name),
                }))
        }
      />
      <Problem>{problem}</Problem>
    </Dialog>
  );
}

function RemoveGroup({ group, onClose }: ManageProps) {
  const remove = useMutation(api.groups.remove);
  const { run, ...state } = useRun();
  const router = useRouter();
  const notify = useNotify();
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
