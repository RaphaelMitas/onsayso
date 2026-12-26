import { Button } from '@ui-sdk/react/button';
import type { FunctionReturnType } from 'convex/server';
import { enterDemo } from '@/app/actions';
import type { api } from '@/convex/_generated/api';
import { PersonMark } from '../ui/marks';
import { NextIcon } from '../ui/icons';
import { Tag } from '../ui/Rows';

export function Personas({ personas }: { personas: FunctionReturnType<typeof api.demo.personas> }) {
  return (
    <form action={enterDemo} className="divide-y divide-line overflow-hidden rounded-lg border border-line">
      {personas.map((persona) => (
        <Button
          key={persona.key}
          type="submit"
          name="person"
          value={persona.key}
          disabled={persona.paused}
          className="flex w-full items-center gap-3 bg-raised px-3.5 py-3 text-left transition-colors not-data-disabled:hover:bg-fill focus-visible:-outline-offset-2 data-disabled:cursor-not-allowed data-disabled:text-soft"
        >
          <PersonMark name={persona.name} />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{persona.name}</span>
            <span className="block text-soft">
              {persona.team}. {persona.role}
            </span>
          </span>
          {persona.paused ? <Tag>Paused</Tag> : <NextIcon className="size-4 text-soft" />}
        </Button>
      ))}
    </form>
  );
}
