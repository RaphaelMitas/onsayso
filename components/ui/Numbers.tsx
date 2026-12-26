import type { ReactNode } from 'react';

type NumberFact = { label: string; value: string | null; note?: ReactNode; missing: string };

export function Numbers({ facts, label }: { facts: NumberFact[]; label: string }) {
  return (
    <dl aria-label={label} className="grid gap-x-8 gap-y-5 sm:grid-cols-2 print:grid-cols-2">
      {facts.map((fact) => (
        <div key={fact.label} className="border-t border-line pt-3">
          <dt className="text-soft">{fact.label}</dt>
          <dd>
            <div className={fact.value ? 'text-2xl leading-8 font-semibold tracking-tight' : 'font-medium'}>
              {fact.value ?? fact.missing}
            </div>
            {fact.value && fact.note && <div className="text-soft">{fact.note}</div>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
