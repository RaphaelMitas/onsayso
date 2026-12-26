'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { firstName, joinWords, lowerFirst, throughWords } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Button, ButtonLink } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { TextArea } from '../ui/Fields';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { RowsLoading, Section } from '../ui/Page';
import { Row, Rows } from '../ui/Rows';
import { AccessMap } from './AccessMap';
import { AddToGroup } from './AddToGroup';
import { HandOverList, runWords, useHandover } from './HandOver';

export type Person = FunctionReturnType<typeof api.people.list>[number];
type Explained = FunctionReturnType<typeof api.access.explain>;

const FEW_TOOLS = 5;

function wayWords({ tools }: Explained) {
  const through = (type: 'everyone' | 'group' | 'person') =>
    tools.filter((tool) => tool.reasons.some((reason) => reason.type === type));
  const groups = new Set(
    through('group').flatMap(({ reasons }) => reasons.flatMap(({ type, name }) => (type === 'group' ? [name] : []))),
  );
  const parts = [
    { count: through('everyone').length, words: 'open to everyone' },
    { count: through('group').length, words: `through ${plural(groups.size, 'group', 'groups')}` },
    { count: through('person').length, words: 'opened personally' },
  ];
  return joinWords(parts.filter(({ count }) => count > 0).map(({ count, words }) => `${count} ${words}`));
}

export function WhyPerson({ person }: { person: Person }) {
  const explained = useQuery(api.access.explain, { personId: person.id });
  if (!explained) return null;
  const name = firstName(person.name);
  if (person.status !== 'active') return <p>{name} is paused and can’t use anything right now.</p>;
  if (explained.tools.length === 0) return <p>{name} can’t use any tool yet.</p>;
  const eachTool = () =>
    joinWords(
      explained.tools.map((tool) => {
        const ways = [...new Set(tool.reasons.map((reason) => lowerFirst(throughWords(reason))))];
        return `${tool.name} (${joinWords(ways)})`;
      }),
    );
  return (
    <div className="grid gap-5">
      <p className="max-w-prose">
        {explained.tools.length > FEW_TOOLS
          ? `${name} can use ${explained.tools.length} tools: ${wayWords(explained)}.`
          : `${name} can use ${eachTool()}.`}
      </p>
      <AccessMap explained={explained} />
    </div>
  );
}

export function ManagePerson({ person }: { person: Person }) {
  const { me } = useViewer();
  const guardian = useQuery(api.settings.whatWeStore)?.guardian;
  const update = useMutation(api.people.update);
  const { run, pending, problem } = useRun();
  const [open, setOpen] = useState<'record' | 'admin' | 'pause' | 'group' | null>(null);
  const close = () => setOpen(null);
  const name = firstName(person.name);
  const isPaused = person.status === 'suspended';
  const groups = useQuery(api.access.explain, { personId: person.id })?.groups;
  const outside = useQuery(api.tools.home)?.find((tool) => tool.browser === 'own' && tool.status === 'active');
  const outsideNote = outside && `Accounts in cloud apps like ${outside.name} stay open. Close those there.`;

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
          title="Groups"
          meta={
            groups &&
            (groups.length === 0 ? (
              `${name} is in no group.`
            ) : (
              <span className="flex flex-wrap gap-x-3">
                {groups.map((group) => (
                  <Link key={group.id} href={`/groups/${group.id}`} className="underline underline-offset-3">
                    {group.name}
                  </Link>
                ))}
              </span>
            ))
          }
          aside={!isPaused && <Button onClick={() => setOpen('group')}>Add to a group</Button>}
        />
        <Row
          title="Record"
          meta={
            person.id === me.id
              ? 'What you and your AI apps did.'
              : `What ${name} and their AI apps did. ${guardian ? `${guardian} has to agree first. ` : ''}${name} sees that you opened it, and why.`
          }
          aside={
            person.id === me.id ? (
              <ButtonLink href="/activity">Open your record</ButtonLink>
            ) : (
              <Button onClick={() => setOpen('record')}>
                {guardian ? 'Ask to open the record' : 'Open the record'}
              </Button>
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
              ? `${name} can’t sign in, and their AI apps can’t do anything.`
              : `Pausing stops everything here at once, in the browser and for AI apps. ${outsideNote ?? ''}`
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
      {open === 'group' && <AddToGroup person={person} isIn={groups?.map(({ id }) => id) ?? []} onClose={close} />}
      {open === 'pause' && <PausePerson person={person} outsideNote={outsideNote} onClose={close} />}
    </Section>
  );
}

type PauseProps = { person: Person; outsideNote: string | undefined; onClose: () => void };

function PausePerson({ person, outsideNote, onClose }: PauseProps) {
  const pause = useMutation(api.people.pause);
  const { run, ...state } = useRun();
  const leaving = useQuery(api.people.leaving, { personId: person.id });
  const { handover, ...choices } = useHandover(leaving);
  const name = firstName(person.name);
  const runs = leaving && runWords(leaving);
  const confirm = () =>
    run(async () => {
      await pause({ personId: person.id, handover });
      notify(runs ? `${name} is paused, ${runs} handed over` : `${name} is paused`);
    });
  return (
    <ConfirmDialog
      title={`Pause ${name}?`}
      confirm={runs ? `Pause ${name} and hand over ${runs}` : `Pause ${name}`}
      danger
      disabled={!leaving}
      onConfirm={confirm}
      onClose={onClose}
      {...state}
    >
      {!leaving ? (
        <RowsLoading count={2} />
      ) : (
        <>
          <div className="grid gap-1.5">
            <p className="font-medium">This stops at once:</p>
            <ul className="list-disc pl-5">
              <li>{name} can’t sign in here or open tools that check access here.</li>
              <li>
                {leaving.aiApps > 0
                  ? `${plural(leaving.aiApps, 'connected AI app', 'connected AI apps')} can’t do anything for ${name} any more.`
                  : `No AI app can do anything for ${name}.`}
              </li>
              {leaving.requests > 0 && (
                <li>
                  {plural(leaving.requests, 'open request waits', 'open requests wait')} until {name} is back.
                </li>
              )}
            </ul>
          </div>
          {runs && (
            <div className="grid gap-2">
              <p className="font-medium">
                {name} runs {runs}. Who takes over?
              </p>
              <HandOverList run={leaving} except={[person.id]} {...choices} />
            </div>
          )}
          <p className="text-soft">
            Nothing is deleted. If you let {name} back in, everything is as before, only AI apps have to be connected
            again
            {runs ? ', except what you hand over now' : ''}. {outsideNote}
          </p>
        </>
      )}
    </ConfirmDialog>
  );
}

function OpenRecord({ person, onClose }: { person: Person; onClose: () => void }) {
  const openRecord = useMutation(api.activity.openRecord);
  const guardian = useQuery(api.settings.whatWeStore)?.guardian;
  const { run, ...state } = useRun();
  const router = useRouter();
  const [reason, setReason] = useState('');
  const name = firstName(person.name);
  const open = () => run(async () => router.push(`/activity/${await openRecord({ personId: person.id, reason })}`));
  return (
    <ConfirmDialog
      title={`Open the record of ${person.name}`}
      confirm={guardian ? `Ask ${guardian}` : 'Open the record'}
      disabled={!reason.trim()}
      onConfirm={() => void open()}
      onClose={onClose}
      {...state}
    >
      <TextArea
        label="Why do you need to see it?"
        hint={
          guardian
            ? `${guardian} has to agree first. ${guardian} and ${name} see your name and this reason.`
            : `${name} sees your name and this reason. The record stays open for 30 minutes.`
        }
        value={reason}
        onValueChange={setReason}
        maxLength={300}
        required
      />
    </ConfirmDialog>
  );
}
