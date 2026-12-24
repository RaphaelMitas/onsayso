'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { Picker } from './Picker';
import { PersonMark } from './marks';

export type PickedPerson = { id: Id<'people'>; name: string };

type PersonPickerProps = { label: string; except?: Id<'people'>[]; onPick: (person: PickedPerson) => void };

export function PersonPicker({ label, except = [], onPick }: PersonPickerProps) {
  const [text, setText] = useState('');
  const people = useQuery(api.people.search, { text });
  return (
    <Picker
      label={label}
      text={text}
      onText={setText}
      empty="Nobody found."
      options={people
        ?.filter((person) => !except.includes(person.id))
        .map((person) => ({
          key: person.id,
          mark: <PersonMark name={person.name} />,
          name: person.name,
          meta: person.team ?? person.email,
          onPick: () => onPick(person),
        }))}
    />
  );
}
