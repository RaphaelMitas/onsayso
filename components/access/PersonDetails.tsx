'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { firstName, joinWords, lowerFirst, throughWords } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Button, ButtonLink } from '../ui/Button';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { TextArea } from '../ui/Fields';
import { Problem } from '../ui/Message';
import { useNotify } from '../ui/Notice';
import { Section } from '../ui/Page';
import { Row, Rows } from '../ui/Rows';
import { AccessMap } from './AccessMap';

export type Person = FunctionReturnType<typeof api.people.list>[number];

export function WhyPerson({ person }: { person: Person }) {
  const explained = useQuery(api.access.explain, { personId: person.id });
  if (!explained) return null;
  const name = firstName(person.name);
  if (person.status !== 'active') return <p>{name} is paused and can’t use anything right now.</p>;
  if (explained.tools.length === 0) return <p>{name} can’t use any tool yet.</p>;
  return (
    <div className="grid gap-5">
      <p className="max-w-prose">
        {name} can use{' '}
        {joinWords(
          explained.tools.map((tool) => {
            const ways = [...new Set(tool.reasons.map((reason) => lowerFirst(throughWords(reason))))];
            return `${tool.name} (${joinWords(ways)})`;
          }),
        )}
        .
      </p>
      <AccessMap explained={explained} />
    </div>
  );
}

export function ManagePerson({ person }: { person: Person }) {
  const { me } = useViewer();
  const update = useMutation(api.people.update);
  const { run, pending, problem } = useRun();
  const notify = useNotify();
  const [open, setOpen] = useState<'record' | 'admin' | 'pause' | null>(null);
  const close = () => setOpen(null);
  const name = firstName(person.name);
  const isPaused = person.status === 'suspended';

  const save = (change: { isAdmin?: boolean; status?: Person['status'] }, saved: string) =>
    void run(async () => {
      await update({ personId: person.id, ...change });
      notify(saved);
      close();
    });

  return (
    <Section title={`About ${name}`}>
      <Rows>
        <Row
          title="Record"
          meta={
            person.id === me.id
              ? 'What you and your agents did.'
              : `What ${name} and their agents did. ${name} sees that you opened it, and why.`
          }
          aside={
            person.id === me.id ? (
              <ButtonLink href="/activity">Open your record</ButtonLink>
            ) : (
              <Button onClick={() => setOpen('record')}>Open the record</Button>
            )
          }
        />
        <Row
          title={person.isAdmin ? 'Admin' : 'Not an admin'}
          meta="Admins decide about every tool, group and setting."
          aside={
            <Button onClick={() => setOpen('admin')}>{person.isAdmin ? 'Remove as admin' : 'Make an admin'}</Button>
          }
        />
        <Row
          title={isPaused ? 'Paused' : 'Active'}
          meta={
            isPaused
              ? `${name} can’t sign in, and their agents can’t do anything.`
              : 'Pausing stops everything at once, in the browser and for agents.'
          }
          aside={
            isPaused ? (
              <Button pending={pending} onClick={() => save({ status: 'active' }, `${name} is back`)}>
                Let {name} back in
              </Button>
            ) : (
              <Button look="danger" onClick={() => setOpen('pause')}>
                Pause
              </Button>
            )
          }
        />
      </Rows>
      {!open && <Problem>{problem}</Problem>}
      {open === 'record' && <OpenRecord person={person} onClose={close} />}
      {open === 'admin' && (
        <ConfirmDialog
          title={person.isAdmin ? `Remove ${name} as admin?` : `Make ${name} an admin?`}
          confirm={person.isAdmin ? 'Remove as admin' : 'Make an admin'}
          danger={person.isAdmin}
          pending={pending}
          problem={problem}
          onConfirm={() =>
            save(
              { isAdmin: !person.isAdmin },
              person.isAdmin ? `${name} is no longer an admin` : `${name} is an admin now`,
            )
          }
          onClose={close}
        >
          <p>
            {person.isAdmin
              ? `${name} keeps the tools they have, and still decides about tools they run.`
              : `${name} can then open and close every tool for everyone, turn on new tools, change the settings, and open other people’s records with a reason.`}
          </p>
        </ConfirmDialog>
      )}
      {open === 'pause' && (
        <ConfirmDialog
          title={`Pause ${name}?`}
          confirm={`Pause ${name}`}
          danger
          pending={pending}
          problem={problem}
          onConfirm={() => save({ status: 'suspended' }, `${name} is paused`)}
          onClose={close}
        >
          <p>
            {name} is locked out right away, and so are their agents. Nothing is deleted. If you let {name} back in,
            everything is as before.
          </p>
        </ConfirmDialog>
      )}
    </Section>
  );
}

function OpenRecord({ person, onClose }: { person: Person; onClose: () => void }) {
  const openRecord = useMutation(api.activity.openRecord);
  const { run, pending, problem } = useRun();
  const router = useRouter();
  const [reason, setReason] = useState('');
  const name = firstName(person.name);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => router.push(`/activity/${await openRecord({ personId: person.id, reason })}`));
  };
  return (
    <Dialog title={`Open the record of ${person.name}`} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <TextArea
          label="Why do you need to see it?"
          hint={`${name} sees your name and this reason. The record stays open for 30 minutes.`}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={300}
          required
        />
        <Problem>{problem}</Problem>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" look="primary" pending={pending} disabled={!reason.trim()}>
            Open the record
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Dialog>
  );
}
