import { Button } from '@ui-sdk/react/button';
import type { FunctionReturnType } from 'convex/server';
import { enterDemo } from '@/app/actions';
import type { api } from '@/convex/_generated/api';
import { PersonMark } from '../ui/marks';
import { NextIcon } from '../ui/icons';
import { Tag } from '../ui/Rows';

type PersonasProps = { personas: FunctionReturnType<typeof api.demo.personas>; inOneRow?: boolean };

const looks = {
  list: {
    form: 'divide-y divide-line overflow-hidden rounded-lg border border-line',
    button: 'w-full items-center px-3.5 focus-visible:-outline-offset-2',
  },
  row: {
    form: 'flex snap-x gap-2.5 overflow-x-auto p-1 -m-1 max-lg:-mx-4 max-lg:scroll-px-4 max-lg:px-4 lg:grid lg:grid-cols-5',
    button: 'w-44 flex-none snap-start flex-col rounded-xl border border-line px-3.5 lg:w-auto',
  },
};

export function Personas({ personas, inOneRow = false }: PersonasProps) {
  const look = inOneRow ? looks.row : looks.list;
  return (
    <form action={enterDemo} className={look.form}>
      {personas.map((persona) => (
        <Button
          key={persona.key}
          type="submit"
          name="person"
          value={persona.key}
          disabled={persona.paused}
          className={`flex gap-3 bg-raised py-3 text-left transition-colors not-data-disabled:hover:bg-fill data-disabled:cursor-not-allowed data-disabled:text-soft ${look.button}`}
        >
          <PersonMark name={persona.name} />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{persona.name}</span>
            <span className="block text-soft">
              {persona.team}. {persona.role}
            </span>
          </span>
          {persona.paused ? <Tag>Paused</Tag> : !inOneRow && <NextIcon className="size-4 text-soft" />}
        </Button>
      ))}
    </form>
  );
}
