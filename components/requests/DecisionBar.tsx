import type { ReactNode } from 'react';

export function DecisionBar({ children }: { children: ReactNode }) {
  return (
    <div className="max-md:pb-32 md:sticky md:bottom-0 md:bg-page md:py-3">
      <div
        data-decision-bar
        className="grid gap-2.5 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:border-t max-md:border-line max-md:bg-side max-md:px-4 max-md:pt-3 max-md:pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
      >
        {children}
      </div>
    </div>
  );
}

export function DecisionButtons({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-2 max-md:grid max-md:grid-cols-2 max-md:first:*:col-span-2 max-md:*:first:col-span-2">
      {children}
    </div>
  );
}
