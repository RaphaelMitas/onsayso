import type { ReactNode } from 'react';
import { Facts } from '../ui/Facts';
import { Fold } from '../ui/Fold';
import { AgentMark, PersonMark } from '../ui/marks';

type SaidProps = { by: string; isAgent?: boolean; children: ReactNode };

export function Said({ by, isAgent = false, children }: SaidProps) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5">
      {isAgent ? <AgentMark /> : <PersonMark name={by} />}
      <div className="grid max-w-prose gap-2.5 text-base">
        <span className="flex min-h-8.5 items-center text-sm font-semibold">{by}</span>
        <div className="-mt-3 grid justify-items-start gap-3">{children}</div>
      </div>
    </li>
  );
}

export function Coming({ number, children }: { number: number; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3.5 text-soft">
      <span
        aria-hidden="true"
        className="grid size-8.5 place-items-center rounded-full border border-dashed border-edge text-sm tabular-nums"
      >
        {number}
      </span>
      {children}
    </li>
  );
}

type ToolCallProps = { action: { title: string; tool: string; name: string }; answer: string };

export function ToolCall({ action, answer }: ToolCallProps) {
  return (
    <div className="w-full border-l-2 border-edge py-0.5 pl-3.5 text-soft">
      <p className="font-medium text-ink">Tried: {action.title}</p>
      <p>{answer}</p>
      <Fold label="Details">
        <Facts
          facts={[
            { label: 'Tool', value: action.tool },
            { label: 'Name for AI apps', value: <code className="font-mono text-[13px]">{action.name}</code> },
          ]}
        />
      </Fold>
    </div>
  );
}
