'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionArgs, FunctionReturnType } from 'convex/server';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { plural } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { joinWords, lowerFirst } from '@/lib/words';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { GroupMark, ToolMark } from '../ui/marks';
import { notify } from '../ui/Notice';
import type { PickedPerson } from '../ui/PersonPicker';
import { PersonPicker } from '../ui/PersonPicker';
import { Row, Rows } from '../ui/Rows';

type Run = Pick<FunctionReturnType<typeof api.people.leaving>, 'tools' | 'groups'>;
type Handover = FunctionArgs<typeof api.access.giveOwners>['handover'];
type Chosen = Record<string, PickedPerson>;

const EVERYTHING = 'everything';
const MOST_NAMED = 4;

export const runWords = ({ tools, groups }: Run) =>
  joinWords([
    ...(tools.length > 0 ? [plural(tools.length, 'tool', 'tools')] : []),
    ...(groups.length > 0 ? [plural(groups.length, 'group', 'groups')] : []),
  ]);

export function useHandover(run: Run | undefined) {
  const [chosen, setChosen] = useState<Chosen>({});
  const nextFor = (item: { id: string; next: PickedPerson }) => chosen[item.id] ?? chosen[EVERYTHING] ?? item.next;
  const give = <T extends string>(items: { id: T; next: PickedPerson }[]) =>
    items.map((item) => ({ id: item.id, next: nextFor(item).id }));
  const handover: Handover = { tools: give(run?.tools ?? []), groups: give(run?.groups ?? []) };
  const choose = (id: string, person: PickedPerson) =>
    setChosen(id === EVERYTHING ? { [EVERYTHING]: person } : { ...chosen, [id]: person });
  return { handover, nextFor, choose };
}

type HandOverListProps = Pick<ReturnType<typeof useHandover>, 'nextFor' | 'choose'> & {
  run: Run;
  except?: Id<'people'>[];
};

export function HandOverList({ run, except, nextFor, choose }: HandOverListProps) {
  const [picking, setPicking] = useState<{ id: string; name: string } | null>(null);
  if (picking) {
    return (
      <div className="grid gap-2">
        <p className="font-medium">Who takes over {picking.name}?</p>
        <PersonPicker
          label="Find by name, email or team"
          except={except}
          onPick={(person) => {
            choose(picking.id, person);
            setPicking(null);
          }}
        />
        <Button className="justify-self-start" onClick={() => setPicking(null)}>
          Back
        </Button>
      </div>
    );
  }
  const items = [
    ...run.tools.map((tool) => ({ ...tool, mark: <ToolMark slug={tool.slug} name={tool.name} /> })),
    ...run.groups.map((group) => ({ ...group, mark: <GroupMark /> })),
  ];
  return (
    <div className="grid gap-2">
      <Rows label="Who takes over">
        {items.map((item) => (
          <Row
            key={item.id}
            mark={item.mark}
            title={item.name}
            meta={`Goes to ${nextFor(item).name}`}
            aside={
              <Button onClick={() => setPicking(item)} aria-label={`Choose someone else for ${item.name}`}>
                Change
              </Button>
            }
          />
        ))}
      </Rows>
      {items.length > 1 && (
        <Button className="justify-self-start" onClick={() => setPicking({ id: EVERYTHING, name: 'everything' })}>
          Give everything to one person
        </Button>
      )}
    </div>
  );
}

type Ownerless = FunctionReturnType<typeof api.access.withoutOwner>;

export function WithoutOwner({ found }: { found: Ownerless }) {
  const [open, setOpen] = useState(false);
  const count = found.tools.length + found.groups.length;
  if (count === 0) return null;
  const names = [...found.tools, ...found.groups].map(({ name }) => name);
  const shown = count > MOST_NAMED ? [...names.slice(0, MOST_NAMED - 1), `${count - MOST_NAMED + 1} more`] : names;
  return (
    <div className="mb-7 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg bg-fill px-4 py-3">
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="font-semibold">Nobody active runs {runWords(found)}</h2>
        <p className="text-soft">{joinWords(shown)}. Requests go to the admins until someone takes over.</p>
      </div>
      <Button onClick={() => setOpen(true)}>Choose who takes over</Button>
      {open && <GiveOwners found={found} onClose={() => setOpen(false)} />}
    </div>
  );
}

function GiveOwners({ found, onClose }: { found: Ownerless; onClose: () => void }) {
  const giveOwners = useMutation(api.access.giveOwners);
  const sendsEmail = useQuery(api.settings.whatWeStore)?.sendsEmail;
  const { run, ...state } = useRun();
  const [frozen] = useState(found);
  const { handover, ...choices } = useHandover(frozen);
  const save = () =>
    run(async () => {
      await giveOwners({ handover });
      notify(`${runWords(frozen)} handed over`);
    });
  return (
    <ConfirmDialog
      title="Who takes over?"
      confirm={`Hand over ${lowerFirst(runWords(frozen))}`}
      onConfirm={save}
      onClose={onClose}
      {...state}
    >
      <p>
        Suggested is someone who knows it or is in the same team, otherwise you. They decide who gets it from now on
        {sendsEmail ? ', and get a mail about it.' : '. No mail is sent, so tell them.'}
      </p>
      <HandOverList run={frozen} {...choices} />
    </ConfirmDialog>
  );
}
