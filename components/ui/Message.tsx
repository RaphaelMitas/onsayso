import type { ReactNode } from 'react';

export function Problem({ children }: { children: string | null }) {
  return (
    <p role="alert" className="font-medium text-no empty:hidden">
      {children}
    </p>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <div className="rounded-lg bg-fill px-3.5 py-2.5">{children}</div>;
}

export function Offer({ action, children }: { action: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-lg bg-fill px-4 py-3">
      <p className="min-w-0 flex-1 basis-60">{children}</p>
      {action}
    </div>
  );
}
