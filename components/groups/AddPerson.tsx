'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { peopleWords } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { firstName, joinWords, levelLabel } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { GroupMark, PersonMark, ToolMark } from '../ui/marks';
import { useNotify } from '../ui/Notice';
import { RowsLoading } from '../ui/Page';
import type { PickedPerson } from '../ui/PersonPicker';
import { PersonPicker } from '../ui/PersonPicker';
import { Picker } from '../ui/Picker';
import { Row, Rows } from '../ui/Rows';

export type GroupDetails = NonNullable<FunctionReturnType<typeof api.groups.get>>;
type AddProps = { group: GroupDetails; onClose: () => void };

export function AddPerson({ group, onClose }: AddProps) {
  const [person, setPerson] = useState<PickedPerson | null>(null);
  if (person) return <ConfirmPerson group={group} person={person} onClose={onClose} />;
  return (
    <Dialog title={`Add someone to ${group.name}`} onClose={onClose}>
      <PersonPicker
        label="Find a person"
        except={group.members.filter((member) => member.isDirect).map((member) => member.id)}
        onPick={setPerson}
      />
    </Dialog>
  );
}

function ConfirmPerson({ group, person, onClose }: AddProps & { person: PickedPerson }) {
  const { me } = useViewer();
  const preview = useQuery(api.groups.previewAdd, { groupId: group.id, personId: person.id });
  const add = useMutation(api.groups.addMember);
  const { run, ...state } = useRun();
  const notify = useNotify();
  const name = firstName(person.name);
  const told = [
    ...new Set((preview?.gains ?? []).flatMap(({ owner }) => (owner && owner !== me.name ? [firstName(owner)] : []))),
  ];
  const confirm = () =>
    run(async () => {
      await add({ groupId: group.id, personId: person.id });
      notify(`${name} is in ${group.name}`);
      onClose();
    });
  return (
    <ConfirmDialog
      title={`Add ${name} to ${group.name}?`}
      mark={<PersonMark name={person.name} />}
      confirm={`Add ${name}`}
      disabled={!preview}
      onConfirm={() => void confirm()}
      onClose={onClose}
      {...state}
    >
      {!preview ? (
        <RowsLoading count={1} />
      ) : preview.gains.length === 0 ? (
        <p>
          This opens nothing new for {name} right now. When the group gets a tool later, {name} gets it too.
        </p>
      ) : (
        <div className="grid gap-2">
          <p>{name} will get:</p>
          <Rows>
            {preview.gains.map((gain) => (
              <Row
                key={gain.slug}
                mark={<ToolMark slug={gain.slug} name={gain.name} />}
                title={gain.name}
                meta={levelLabel[gain.level]}
              />
            ))}
          </Rows>
          {told.length > 0 && <p className="text-soft">{joinWords(told)} will be told.</p>}
        </div>
      )}
    </ConfirmDialog>
  );
}

export function AddDirectoryGroup({ group, onClose }: AddProps) {
  const groups = useQuery(api.groups.list);
  const include = useMutation(api.groups.includeGroup);
  const { run, ...state } = useRun();
  const notify = useNotify();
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
            .filter((candidate) => candidate.name.toLowerCase().includes(text.trim().toLowerCase()))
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
      onClose();
    });
  return (
    <ConfirmDialog
      title={`Add everyone in ${picked.name}?`}
      mark={<GroupMark />}
      confirm={`Add ${peopleWords(picked.size)}`}
      onConfirm={() => void confirm()}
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
