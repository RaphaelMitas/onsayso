'use client';

import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { DAY, dayMonth, firstName } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { TextField } from '../ui/Fields';
import { PersonMark } from '../ui/marks';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';
import type { PickedPerson } from '../ui/PersonPicker';
import { PersonPicker } from '../ui/PersonPicker';

const inputDay = new Intl.DateTimeFormat('sv-SE');

export function StandIn() {
  const { me } = useViewer();
  const found = useQuery(api.standIns.mine);
  const clear = useMutation(api.standIns.clear);
  const { run, pending, problem } = useRun();
  const [choosing, setChoosing] = useState(false);
  if (!found || (!me.ownsTools && found.youDecideFor.length === 0)) return null;
  const { standIn, youDecideFor } = found;
  return (
    <Section title="When someone is away">
      <div className="grid gap-3 border-y border-line py-4">
        {youDecideFor.map(({ name, until }) => (
          <p key={name}>
            You decide for {name} until {dayMonth(until)}.
          </p>
        ))}
        {me.ownsTools && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-1 basis-60">
              {standIn ? (
                <>
                  <span className="font-medium">
                    {standIn.name} decides for you until {dayMonth(standIn.until)}.
                  </span>{' '}
                  You can still decide too.
                </>
              ) : (
                'You will be away? Choose someone who decides about requests for you. It ends by itself.'
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setChoosing(true)}>{standIn ? 'Change' : 'Choose someone'}</Button>
              {standIn && (
                <Button pending={pending} onClick={() => void run(async () => void (await clear({})))}>
                  End now
                </Button>
              )}
            </div>
          </div>
        )}
        <Problem>{problem}</Problem>
      </div>
      {choosing && <ChooseDialog onClose={() => setChoosing(false)} />}
    </Section>
  );
}

function ChooseDialog({ onClose }: { onClose: () => void }) {
  const { me, company } = useViewer();
  const set = useMutation(api.standIns.set);
  const { run, ...state } = useRun();
  const [person, setPerson] = useState<PickedPerson | null>(null);
  const [today] = useState(() => inputDay.format(Date.now()));
  const [day, setDay] = useState(() => inputDay.format(Date.now() + 7 * DAY));
  const until = new Date(`${day}T23:59:59`).getTime();
  const name = person && firstName(person.name);
  const save = async () => {
    if (!person) return false;
    return await run(async () => {
      await set({ personId: person.id, until });
      notify(`${name} decides for you until ${dayMonth(until)}`);
    });
  };
  return (
    <ConfirmDialog
      title="Who decides for you?"
      confirm={name && day ? `Let ${name} decide until ${dayMonth(until)}` : 'Save'}
      disabled={!person || !day}
      onConfirm={save}
      onClose={onClose}
      {...state}
    >
      {person ? (
        <>
          <div className="flex items-center gap-3 rounded-lg border border-line p-2 pl-3">
            <PersonMark name={person.name} />
            <span className="min-w-0 flex-1 font-medium wrap-anywhere">{person.name}</span>
            <Button onClick={() => setPerson(null)}>Change</Button>
          </div>
          <TextField
            label="Last day"
            hint="It ends by itself after this day."
            type="date"
            min={today}
            value={day}
            onValueChange={setDay}
            autoFocus
            required
          />
          <p className="text-soft">
            {name} {company.sendsMail && 'gets the emails about requests for your tools and '}can open for the person
            who asks, decline and ask back. Not for groups, not for more than was asked, not for their own requests and
            not for yours. When it ends you see what {name} decided.
          </p>
        </>
      ) : (
        <PersonPicker label="Find a person" except={[me.id]} onPick={setPerson} />
      )}
    </ConfirmDialog>
  );
}
