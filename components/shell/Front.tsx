import type { ReactNode } from 'react';
import { productName } from '@/lib/product';
import { GroupMark } from '../ui/marks';

export function Front({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-center gap-6 px-4 py-10">
      <title>{`${title} · ${productName}`}</title>
      <div className="flex items-center gap-2 font-semibold">
        <GroupMark size="small" />
        {productName}
      </div>
      <h1 className="text-[26px] leading-8 font-semibold tracking-tight">{title}</h1>
      {children}
    </main>
  );
}
