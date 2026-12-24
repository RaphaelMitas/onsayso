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
