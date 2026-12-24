import type { ReactNode } from 'react';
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

type ToolCallProps = { action: { title: string; name: string }; answer: string };

export function ToolCall({ action, answer }: ToolCallProps) {
  return (
    <div className="w-full border-l-2 border-edge py-0.5 pl-3.5 text-soft">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-medium text-ink">Tried: {action.title}</span>
        <code className="font-mono text-xs wrap-anywhere">{action.name}</code>
      </p>
      <p>{answer}</p>
    </div>
  );
}
