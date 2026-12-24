import type { ReactNode } from 'react';

type SaidProps = { by: string; isAgent?: boolean; children: ReactNode };

export function Said({ by, isAgent = false, children }: SaidProps) {
  return (
    <li className={`grid max-w-[min(34rem,92%)] gap-1 ${isAgent ? '' : 'justify-self-end'}`}>
      <span className={`text-xs font-semibold text-soft ${isAgent ? '' : 'text-right'}`}>{by}</span>
      <div
        className={`grid gap-3 rounded-xl px-3.5 py-2.5 text-base ${isAgent ? 'border border-line bg-raised' : 'bg-tint'}`}
      >
        {children}
      </div>
    </li>
  );
}

export function ToolCall({ name, answer }: { name: string; answer: string }) {
  return (
    <li className="grid max-w-[min(34rem,92%)] gap-0.5 border-l-2 border-edge pl-3.5 text-soft">
      <code className="font-mono text-[13px] text-ink wrap-anywhere">{name}</code>
      <span>{answer}</span>
    </li>
  );
}
