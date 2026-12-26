'use client';

import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import type { Level } from '@/convex/lib/access';
import { covers } from '@/convex/lib/access';
import { peopleWords } from '@/convex/lib/describe';
import { PILOT_TOOLS } from '@/convex/lib/pilot';
import { useRun } from '@/lib/useRun';
import { lowerFirst } from '@/lib/words';
import { ReviewChanges } from '../access/ReviewChanges';
import type { PickedGroup } from '../groups/GroupPicker';
import { GroupPicker } from '../groups/GroupPicker';
import { Button } from '../ui/Button';
import { Checkbox, Choices } from '../ui/Choices';
import { ConfirmDialog } from '../ui/Dialog';
import { ToolMark } from '../ui/marks';
import { RowsLoading } from '../ui/Page';
import { Empty } from '../ui/Rows';
import { heldWords } from './heldWords';

const ENOUGH_PEOPLE = 10;

export function PilotForm() {
  const [group, setGroup] = useState<PickedGroup | null>(null);
  return group ? (
    <PilotTools key={group.id} group={group} onBack={() => setGroup(null)} />
  ) : (
    <PilotGroup onPick={setGroup} />
  );
}

function PilotGroup({ onPick }: { onPick: (group: PickedGroup) => void }) {
  return (
    <div className="grid gap-3">
      <h2 className="text-[15px] font-semibold">1. Which group starts?</h2>
      <p className="max-w-prose text-soft">
        Best are people who already share a tool and ask each other. With fewer than {ENOUGH_PEOPLE} people the app
        can’t show how many joined in, because that could point at someone. You can make a new group under Groups.
      </p>
      <GroupPicker onPick={onPick} />
    </div>
  );
}

function PilotTools({ group, onBack }: { group: PickedGroup; onBack: () => void }) {
  const subject = { type: 'group' as const, id: group.id };
  const tools = useQuery(api.pilots.choices, { groupId: group.id });
  const start = useMutation(api.pilots.start);
  const { run, ...state } = useRun();
  const [chosen, setChosen] = useState<Id<'tools'>[]>([]);
  const [level, setLevel] = useState<Level>('look');
  const [isReviewing, setIsReviewing] = useState(false);
  const picked = (tools ?? []).filter(({ id }) => chosen.includes(id));
  const missing = picked
    .filter((tool) => !covers(tool.group, level) && !covers(tool.everyone, level))
    .map(({ id, slug, name }) => ({ tool: { id, slug, name }, subject, subjectName: group.name, level }));
  const begin = async () => {
    await start({ groupId: group.id, toolIds: chosen, level });
  };
  const close = () => setIsReviewing(false);
  const alreadyOpen = picked.flatMap((tool) => {
    const words = heldWords(tool, group.size, level);
    return words ? [<p key={tool.id}>{`${tool.name} is ${lowerFirst(words)}`}</p>] : [];
  });

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">
          {group.name}, {peopleWords(group.size)}
        </h2>
        <Button onClick={onBack}>Choose another group</Button>
      </div>
      <div className="grid gap-2.5">
        <h2 className="text-[15px] font-semibold">2. Which tools? Up to {PILOT_TOOLS}.</h2>
        {!tools ? (
          <RowsLoading />
        ) : tools.length === 0 ? (
          <Empty>There is no tool yet that can be opened for a group. Add one first.</Empty>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {tools.map(({ id, slug, name, owner, ...held }) => (
              <li key={id}>
                <label className="flex min-h-11 items-center gap-3 py-2.5">
                  <Checkbox
                    checked={chosen.includes(id)}
                    disabled={chosen.length === PILOT_TOOLS && !chosen.includes(id)}
                    onChange={(isChosen) =>
                      setChosen(isChosen ? [...chosen, id] : chosen.filter((each) => each !== id))
                    }
                  />
                  <ToolMark slug={slug} name={name} />
                  <span>
                    <span className="block font-medium">{name}</span>
                    <span className="block text-soft">
                      {owner} runs it. {heldWords(held, group.size, level)}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Choices<Level>
        legend="3. What may they do?"
        value={level}
        onChange={setLevel}
        options={[
          { value: 'look', label: 'Look things up', detail: 'The calm start. They can ask the owner for more.' },
          {
            value: 'change',
            label: 'Look up and change things',
            detail: 'Changes ask the person first, unless the owner decided otherwise.',
          },
        ]}
      />
      <Button
        look="primary"
        className="justify-self-start"
        disabled={chosen.length === 0}
        onClick={() => setIsReviewing(true)}
      >
        Start the pilot
      </Button>
      {isReviewing &&
        (missing.length > 0 ? (
          <ReviewChanges changes={missing} save={begin} onSaved={close} onClose={close}>
            {alreadyOpen}
          </ReviewChanges>
        ) : (
          <ConfirmDialog
            title={`Start the pilot with ${group.name}?`}
            confirm="Start the pilot"
            onConfirm={() => run(begin)}
            onClose={close}
            {...state}
          >
            <p>Nothing new is opened.</p>
            {alreadyOpen}
          </ConfirmDialog>
        ))}
    </div>
  );
}
