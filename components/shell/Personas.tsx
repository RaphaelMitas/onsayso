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
        <button
          key={persona.key}
          name="person"
          value={persona.key}
          disabled={persona.paused}
          className="flex w-full items-center gap-3 bg-raised px-3.5 enabled:hover:bg-fill disabled:cursor-not-allowed disabled:text-soft py-3 text-left transition-colors focus-visible:-outline-offset-2"
        >
          <PersonMark name={persona.name} />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{persona.name}</span>
            <span className="block text-soft">
              {persona.team}. {persona.role}
            </span>
          </span>
          {persona.paused ? <Tag>Paused</Tag> : <NextIcon className="size-4 text-soft" />}
        </button>
      ))}
    </form>
  );
}
