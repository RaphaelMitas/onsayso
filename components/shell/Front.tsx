import type { ReactNode } from 'react';
import { productName } from '@/lib/product';
import { GroupMark } from '../ui/marks';

type FrontProps = { title: string; aside?: ReactNode; children: ReactNode };

export function Front({ title, aside, children }: FrontProps) {
  return (
    <main
      className={`mx-auto grid min-h-dvh content-center items-center gap-x-20 gap-y-10 px-4 py-10 ${aside ? 'max-w-xl lg:max-w-5xl lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]' : 'max-w-xl'}`}
    >
      <title>{`${title} · ${productName}`}</title>
      <div className="grid gap-6">
        <div className="flex items-center gap-2 font-semibold">
          <GroupMark size="small" />
          {productName}
        </div>
        <h1
          className={`font-semibold tracking-tight ${aside ? 'text-[30px] leading-9 lg:text-[38px] lg:leading-11' : 'text-[26px] leading-8'}`}
        >
          {title}
        </h1>
        {children}
      </div>
      {aside}
    </main>
  );
}
