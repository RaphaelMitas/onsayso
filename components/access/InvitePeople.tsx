'use client';

import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { peopleWords, plural } from '@/convex/lib/describe';
import { focusOnMount } from '@/lib/focusOnMount';
import { useInAddress } from '@/lib/useInAddress';
import { useRun } from '@/lib/useRun';
import { joinWords } from '@/lib/words';
import type { PickedGroup } from '../groups/GroupPicker';
import { GroupPicker } from '../groups/GroupPicker';
import { InviteMessage } from '../settings/InviteMessage';
import { Button } from '../ui/Button';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { TextArea } from '../ui/Fields';
import { CloseIcon, PlusIcon } from '../ui/icons';
import { RowsLoading } from '../ui/Page';
import { Tag } from '../ui/Rows';
import { readPeople } from './readPeople';

const MOST = 100;

type Invited = { count: number; added: number; groups: string[] };

export function InvitePeople() {
  const [open, setOpen] = useInAddress('do', 'invite');
  const [invited, setInvited] = useState<Invited | null>(null);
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
          <SendMessage {...invited} onClose={close} />
        ))}
    </>
  );
}

function InviteDialog({ onInvited, onClose }: { onInvited: (invited: Invited) => void; onClose: () => void }) {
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

  const toggle = (picked: PickedGroup) => {
    const others = groups.filter((group) => group.id !== picked.id);
    setGroups(others.length < groups.length ? others : [...groups, picked]);
  };
  const confirm = () =>
    run(async () => {
      const { invited, added } = await inviteMany({
        people: people.map(({ email, name }) => ({ email, name })),
        groupIds: groups.map(({ id }) => id),
      });
      onInvited({ count: invited, added, groups: groups.map(({ name }) => name) });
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
      <div className="grid gap-1.5 not-has-[li]:-mb-4">
        <p role="status" className="font-medium">
          {people.length > 0 && `${peopleWords(people.length)} understood`}
          {people.length > 0 && unclear.length > 0 && `, ${plural(unclear.length, 'line', 'lines')} without an email`}
        </p>
        {people.length > 0 && (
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
        )}
      </div>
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
            source="local"
            autoFocus
            picked={groups.map(({ id }) => id)}
            onPick={(group) => {
              toggle(group);
              setPicking(false);
            }}
          />
        ) : (
          <Button
            ref={groups.length > 0 ? focusOnMount : undefined}
            className="justify-self-start"
            onClick={() => setPicking(true)}
          >
            <PlusIcon className="size-4" />
            {groups.length > 0 ? 'Pick another group' : 'Pick groups'}
          </Button>
        )}
      </div>
    </ConfirmDialog>
  );
}

function SendMessage({ count, added, groups, onClose }: Invited & { onClose: () => void }) {
  const settings = useQuery(api.settings.get);
  const isIn = groups.length > 0 ? `in ${joinWords(groups)}` : 'in no group yet';
  return (
    <Dialog title={count > 0 ? `${peopleWords(count)} can sign in now` : `They are ${isIn} now`} onClose={onClose}>
      {count > 0 && (
        <>
          <p>
            {count === 1 ? 'This person is' : 'They are'} {isIn}.
            {added > 0 &&
              ` ${plural(added, 'person who was already here is', 'people who were already here are')} in ${groups.length === 1 ? 'it' : 'them'} now, too.`}
          </p>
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
