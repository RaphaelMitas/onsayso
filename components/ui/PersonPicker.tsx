'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { Button } from './Button';
import { CloseIcon } from './icons';
import { Picker } from './Picker';
import { PersonMark } from './marks';

export type PickedPerson = { id: Id<'people'>; name: string };

type PersonPickerProps = {
  label: string;
  except?: Id<'people'>[];
  picked?: Id<'people'>[];
  withPaused?: boolean;
  onPick: (person: PickedPerson) => void;
};

export function PersonPicker({ label, except = [], picked = [], withPaused, onPick }: PersonPickerProps) {
  const [text, setText] = useState('');
  const people = useQuery(api.people.search, { text, withPaused });
  return (
    <Picker
      label={label}
      text={text}
      onText={setText}
      empty="Nobody found. Try a name, an email or a team."
      options={people
        ?.filter((person) => !except.includes(person.id))
        .map((person) => ({
          key: person.id,
          mark: <PersonMark name={person.name} />,
          name: person.name,
          meta: [person.team, person.email].filter(Boolean).join(', '),
          isPicked: picked.includes(person.id),
          onPick: () => {
            setText('');
            onPick(person);
          },
        }))}
    />
  );
}

type PeoplePickerProps = {
  label: string;
  except?: Id<'people'>[];
  value: PickedPerson[];
  onChange: (value: PickedPerson[]) => void;
};

export function PeoplePicker({ label, except, value, onChange }: PeoplePickerProps) {
  const without = (id: Id<'people'>) => value.filter((person) => person.id !== id);
  const toggle = ({ id, name }: PickedPerson) => {
    const others = without(id);
    onChange(others.length < value.length ? others : [...value, { id, name }]);
  };
  return (
    <div className="grid gap-3">
      <PersonPicker label={label} except={except} picked={value.map(({ id }) => id)} onPick={toggle} />
      {value.length > 0 && (
        <ul aria-label="Picked" className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
          {value.map((person) => (
            <li key={person.id}>
              <Button onClick={() => toggle(person)} aria-label={`Take ${person.name} off the list`}>
                {person.name}
                <CloseIcon className="size-3.5 text-soft" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
