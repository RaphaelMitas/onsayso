'use client';

import { useMutation } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { PersonMark } from '../ui/marks';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';
import type { PickedPerson } from '../ui/PersonPicker';
import { PersonPicker } from '../ui/PersonPicker';
import { Row, Rows } from '../ui/Rows';
import type { Settings } from './CompanyForm';

export function Guardian({ guardian }: { guardian: Settings['guardian'] }) {
  const { me } = useViewer();
  const askToEnd = useMutation(api.settings.askToEndGuardian);
  const { run, pending, problem } = useRun();
  const [picking, setPicking] = useState(false);
  const pick = <Button onClick={() => setPicking(true)}>{guardian ? 'Name someone else' : 'Name a person'}</Button>;
  return (
    <Section
      title="Second person for records"
      note="Someone, for example from the works council, who has to agree each time before anyone looks into what a person did. Nobody can then look alone."
    >
      <Rows>
        {guardian ? (
          <Row
            mark={<PersonMark name={guardian.name} />}
            title={`${guardian.name} has to agree`}
            meta={guardianWords(guardian)}
            aside={
              guardian.isActive
                ? !guardian.endAskedBy &&
                  guardian.id !== me.id && (
                    <Button
                      pending={pending}
                      onClick={() =>
                        void run(async () => {
                          await askToEnd();
                          notify(`${guardian.name} was asked`);
                        })
                      }
                    >
                      Ask to end this
                    </Button>
                  )
                : pick
            }
          />
        ) : (
          <Row
            title="Nobody"
            meta="An admin can open a record alone, with a reason that the person sees."
            aside={pick}
          />
        )}
      </Rows>
      <Problem>{problem}</Problem>
      {picking && <NameGuardian onClose={() => setPicking(false)} />}
    </Section>
  );
}

function guardianWords({ name, isActive, endAskedBy }: NonNullable<Settings['guardian']>) {
  if (!isActive) return 'Not active here any more, so no record can be opened. Name someone else.';
  if (endAskedBy) return `${endAskedBy} asked to end this. Waiting for the answer.`;
  return `Only with a yes from ${name} can this be changed or switched off.`;
}

export function NameGuardian({ onClose }: { onClose: () => void }) {
  const { me } = useViewer();
  const name = useMutation(api.settings.nameGuardian);
  const { run, ...state } = useRun();
  const [person, setPerson] = useState<PickedPerson | null>(null);
  if (!person) {
    return (
      <Dialog title="Who has to agree?" onClose={onClose}>
        <PersonPicker label="Find a person" except={[me.id]} onPick={setPerson} />
      </Dialog>
    );
  }
  return (
    <ConfirmDialog
      title={`${person.name} has to agree from now on?`}
      confirm={`Name ${person.name}`}
      onConfirm={() =>
        run(async () => {
          await name({ personId: person.id });
          notify(`${person.name} has to agree from now on`);
        })
      }
      onClose={onClose}
      {...state}
    >
      <p>
        You can’t switch this off alone later. {person.name} has to agree to that too. {person.name} sees who asks and
        why, not the record itself.
      </p>
    </ConfirmDialog>
  );
}
