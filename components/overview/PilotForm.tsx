'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import type { Level } from '@/convex/lib/access';
import { covers } from '@/convex/lib/access';
import { peopleWords } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { ReviewChanges } from '../access/ReviewChanges';
import { Button } from '../ui/Button';
import { Checkbox, Choices } from '../ui/Choices';
import { GroupMark, ToolMark } from '../ui/marks';
import { Problem } from '../ui/Message';
import { RowsLoading } from '../ui/Page';
import { Picker } from '../ui/Picker';
import { Empty } from '../ui/Rows';

const MAX_TOOLS = 3;
const ENOUGH_PEOPLE = 10;

type Group = FunctionReturnType<typeof api.groups.list>[number];

export function PilotForm() {
  const [group, setGroup] = useState<Group | null>(null);
  return group ? (
    <PilotTools key={group.id} group={group} onBack={() => setGroup(null)} />
  ) : (
    <PilotGroup onPick={setGroup} />
  );
}

function PilotGroup({ onPick }: { onPick: (group: Group) => void }) {
  const groups = useQuery(api.groups.list);
  const [text, setText] = useState('');
  return (
    <div className="grid gap-3">
      <h2 className="text-[15px] font-semibold">1. Which group starts?</h2>
      <p className="max-w-prose text-soft">
        Best are people who already share a tool and ask each other. With fewer than {ENOUGH_PEOPLE} people the page
        “This week” can’t show how many joined in, because that could point at someone.
      </p>
      <Picker
        label="Find a group"
        text={text}
        onText={setText}
        empty="No group with this name. You can make one under Groups."
        options={groups
          ?.filter(({ name }) => name.toLowerCase().includes(text.trim().toLowerCase()))
          .map((group) => ({
            key: group.id,
            mark: <GroupMark />,
            name: group.name,
            meta: peopleWords(group.size),
            onPick: () => onPick(group),
          }))}
      />
    </div>
  );
}

function PilotTools({ group, onBack }: { group: Group; onBack: () => void }) {
  const subject = { type: 'group' as const, id: group.id };
  const sheet = useQuery(api.access.sheet, { subject });
  const start = useMutation(api.overview.startPilot);
  const { run, pending, problem } = useRun();
  const [chosen, setChosen] = useState<Id<'tools'>[]>([]);
  const [level, setLevel] = useState<Level>('look');
  const [isReviewing, setIsReviewing] = useState(false);
  const tools = sheet?.tools.filter((tool) => tool.allowGroups);
  const missing = (tools ?? [])
    .filter((tool) => chosen.includes(tool.toolId) && !covers(tool.level, level))
    .map(({ toolId, slug, name }) => ({ tool: { id: toolId, slug, name }, subject, subjectName: group.name, level }));
  const begin = () => void run(async () => void (await start({ groupId: group.id, toolIds: chosen })));

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">
          {group.name}, {peopleWords(group.size)}
        </h2>
        <Button onClick={onBack}>Choose another group</Button>
      </div>
      <div className="grid gap-2.5">
        <h2 className="text-[15px] font-semibold">2. Which tools? Up to {MAX_TOOLS}.</h2>
        {!tools ? (
          <RowsLoading />
        ) : tools.length === 0 ? (
          <Empty>There is no tool yet that can be opened for a group. Add one first.</Empty>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {tools.map(({ toolId, slug, name, owner, level: held }) => (
              <li key={toolId}>
                <label className="flex min-h-11 items-center gap-3 py-2.5">
                  <Checkbox
                    checked={chosen.includes(toolId)}
                    disabled={chosen.length === MAX_TOOLS && !chosen.includes(toolId)}
                    onChange={(isChosen) =>
                      setChosen(isChosen ? [...chosen, toolId] : chosen.filter((id) => id !== toolId))
                    }
                  />
                  <ToolMark slug={slug} name={name} />
                  <span>
                    <span className="block font-medium">{name}</span>
                    <span className="block text-soft">
                      {owner} runs it{held ? '. Already open for this group.' : ''}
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
      <Problem>{problem}</Problem>
      <Button
        look="primary"
        className="justify-self-start"
        pending={pending}
        disabled={chosen.length === 0}
        onClick={() => (missing.length > 0 ? setIsReviewing(true) : begin())}
      >
        Start the pilot
      </Button>
      {isReviewing && (
        <ReviewChanges
          changes={missing}
          onSaved={() => {
            setIsReviewing(false);
            begin();
          }}
          onClose={() => setIsReviewing(false)}
        />
      )}
    </div>
  );
}
