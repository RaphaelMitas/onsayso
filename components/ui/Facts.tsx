import type { ReactNode } from 'react';

type Fact = { label: string; value: ReactNode };

export function Facts({ facts }: { facts: Fact[] }) {
  return (
    <dl className="divide-y divide-line border-y border-line text-base">
      {facts.map((fact) => (
        <div key={fact.label} className="grid grid-cols-[minmax(5rem,9rem)_1fr] gap-4 py-2.5">
          <dt className="text-soft">{fact.label}</dt>
          <dd className="font-medium whitespace-pre-wrap wrap-anywhere">{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}
