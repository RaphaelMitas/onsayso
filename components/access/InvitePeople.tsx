'use client';

import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { peopleWords, plural } from '@/convex/lib/describe';
import { useInAddress } from '@/lib/useInAddress';
import { useRun } from '@/lib/useRun';

import { InviteMessage } from '../settings/InviteMessage';
import { Button } from '../ui/Button';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { TextArea } from '../ui/Fields';
import { CloseIcon, PlusIcon } from '../ui/icons';
import { RowsLoading } from '../ui/Page';
import { Tag } from '../ui/Rows';
import { GroupPicker } from './AddToGroup';
import { readPeople } from './readPeople';

const MOST = 100;

type PickedGroup = { id: Id<'groups'>; name: string };

export function InvitePeople() {
  const [open, setOpen] = useInAddress('do', 'invite');
  const [invited, setInvited] = useState<number | null>(null);
  const close = () => setOpen(false);
  return (
    <>
      <Button
        onClick={() => {
          setInvited(null);
          setOpen(true);
        }}
      >
        <PlusIcon className="size-4" />
        Invite people
      </Button>
      {open &&
        (invited === null ? (
          <InviteDialog onInvited={setInvited} onClose={close} />
        ) : (
          <SendMessage invited={invited} onClose={close} />
        ))}
    </>
  );
}

function InviteDialog({ onInvited, onClose }: { onInvited: (count: number) => void; onClose: () => void }) {
  const inviteMany = useMutation(api.people.inviteMany);
  const { run, ...state } = useRun();
  const [text, setText] = useState('');
  const [groups, setGroups] = useState<PickedGroup[]>([]);
  const [picking, setPicking] = useState(false);
  const { people, unclear } = readPeople(text);
  const isTooMany = people.length > MOST;
  const known = useQuery(
    api.people.known,
    people.length > 0 && !isTooMany ? { emails: people.map(({ email }) => email) } : 'skip',
  );
  const knownWith = (email: string) => known?.find((person) => person.email === email);
  const fresh = people.filter(({ email }) => !knownWith(email));
  const count = groups.length > 0 ? people.length : fresh.length;

  const toggle = ({ id, name }: PickedGroup) => {
    const others = groups.filter((group) => group.id !== id);
    setGroups(others.length < groups.length ? others : [...groups, { id, name }]);
  };
  const confirm = () =>
    run(async () => {
      const { invited } = await inviteMany({
        people: people.map(({ email, name }) => ({ email, name })),
        groupIds: groups.map(({ id }) => id),
      });
      onInvited(invited);
    }).then(() => false);

  return (
    <ConfirmDialog
      title="Invite people"
      confirm={
        fresh.length > 0
          ? `Invite ${peopleWords(fresh.length)}`
          : count > 0
            ? `Add ${peopleWords(count)} to ${plural(groups.length, 'group', 'groups')}`
            : 'Invite'
      }
      disabled={count === 0 || isTooMany || known === undefined}
      onConfirm={confirm}
      onClose={onClose}
      {...state}
    >
      <TextArea
        label="Names and work emails"
        hint="One person per line, or paste from a spreadsheet or a mail."
        placeholder={'Ada Moreau, ada@company.com\nBen Ito <ben@company.com>'}
        rows={5}
        value={text}
        onValueChange={setText}
        autoFocus
      />
      {isTooMany && (
        <p role="alert" className="font-medium text-no">
          That is {people.length} people. Invite at most {MOST} at once.
        </p>
      )}
      {people.length > 0 && (
        <div className="grid gap-1.5">
          <p role="status" className="font-medium">
            {peopleWords(people.length)} understood
            {unclear.length > 0 && `, ${plural(unclear.length, 'line', 'lines')} without an email`}
          </p>
          <ul
            tabIndex={0}
            aria-label="Understood"
            className="max-h-44 divide-y divide-line overflow-y-auto border-y border-line"
          >
            {people.map(({ email, name, isGuessed }) => {
              const person = knownWith(email);
              return (
                <li key={email} className="flex flex-wrap items-center gap-x-2 py-1.5">
                  <span className="font-medium wrap-anywhere">{person?.name ?? name}</span>
                  <span className="text-soft wrap-anywhere">{email}</span>
                  {person ? (
                    <Tag>{person.status === 'active' ? 'Already here' : 'Paused, stays paused'}</Tag>
                  ) : (
                    isGuessed && <Tag>Name taken from the email</Tag>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {unclear.length > 0 && (
        <div>
          <p className="font-medium text-no">Not understood, left out:</p>
          <ul className="text-soft">
            {unclear.map((line) => (
              <li key={line} className="wrap-anywhere">
                {line}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid gap-2">
        <p className="font-medium">Groups for all of them</p>
        {groups.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {groups.map((group) => (
              <li key={group.id}>
                <Button onClick={() => toggle(group)} aria-label={`Leave out ${group.name}`}>
                  {group.name}
                  <CloseIcon className="size-3.5 text-soft" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {picking ? (
          <GroupPicker
            picked={groups.map(({ id }) => id)}
            onPick={(group) => {
              toggle(group);
              setPicking(false);
            }}
          />
        ) : (
          <Button className="justify-self-start" onClick={() => setPicking(true)}>
            <PlusIcon className="size-4" />
            {groups.length > 0 ? 'Pick another group' : 'Pick groups'}
          </Button>
        )}
      </div>
    </ConfirmDialog>
  );
}

function SendMessage({ invited, onClose }: { invited: number; onClose: () => void }) {
  const settings = useQuery(api.settings.get);
  return (
    <Dialog
      title={invited > 0 ? `${peopleWords(invited)} can sign in now` : 'They are in the groups now'}
      onClose={onClose}
    >
      {invited > 0 && (
        <>
          <p>Nobody was sent an email. Send this yourself, it says all they need to know:</p>
          {settings ? <InviteMessage settings={settings} /> : <RowsLoading count={1} />}
          <p className="text-soft">They have to sign in with exactly the address you entered.</p>
        </>
      )}
      <Button look="primary" className="justify-self-start" onClick={onClose}>
        Done
      </Button>
    </Dialog>
  );
}
