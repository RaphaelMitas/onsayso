'use client';

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import type { ReactNode } from 'react';
import { ChevronIcon } from './icons';

export function Fold({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Collapsible>
      <CollapsibleTrigger className="group -ml-1 inline-flex min-h-8 items-center gap-1.5 rounded px-1 text-soft hover:text-ink max-md:min-h-11">
        <ChevronIcon className="size-3.5 -rotate-90 transition-transform group-data-open:rotate-0 in-data-open:rotate-0" />
        {label}
      </CollapsibleTrigger>
      <CollapsiblePanel className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 data-ending-style:h-0 data-starting-style:h-0">
        <div className="pt-2 pb-1">{children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
