import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { peopleWords } from '@/convex/lib/describe';
import { matches } from '@/convex/lib/matching';
import { GroupMark } from '../ui/marks';
import { Picker } from '../ui/Picker';

export type PickedGroup = FunctionReturnType<typeof api.groups.list>[number];

type GroupPickerProps = {
  source?: PickedGroup['source'];
  except?: Id<'groups'>[];
  picked?: Id<'groups'>[];
  autoFocus?: boolean;
  onPick: (group: PickedGroup) => void;
};

export function GroupPicker({ source, except = [], picked = [], autoFocus, onPick }: GroupPickerProps) {
  const groups = useQuery(api.groups.list);
  const [text, setText] = useState('');
  return (
    <Picker
      label={source === 'directory' ? 'Find a group from the directory' : 'Find a group'}
      text={text}
      onText={setText}
      autoFocus={autoFocus}
      empty={source === 'local' ? 'No group found that can be changed here.' : 'No group found.'}
      options={groups
        ?.filter((group) => (source === undefined || group.source === source) && !except.includes(group.id))
        .filter((group) => matches(text, group.name))
        .map((group) => ({
          key: group.id,
          mark: <GroupMark />,
          name: group.name,
          meta: peopleWords(group.size),
          isPicked: picked.includes(group.id),
          onPick: () => onPick(group),
        }))}
    />
  );
}
