import type { ReactNode } from 'react';
import { productName } from '@/lib/product';
import { GroupMark } from '../ui/marks';

type FrontProps = { title: string; aside?: ReactNode; below?: ReactNode; children: ReactNode };

export function Front({ title, aside, below, children }: FrontProps) {
  const sentences = title.split(/(?<=\.) /);
  return (
    <main
      className={`mx-auto min-h-dvh content-center px-4 py-8 lg:px-8 ${aside ? 'max-w-xl lg:max-w-6xl' : 'max-w-xl'}`}
    >
      <title>{`${title} · ${productName}`}</title>
      <div className="mb-7 flex items-center gap-2 font-semibold lg:mb-10">
        <GroupMark size="small" />
        {productName}
      </div>
      <div
        className={`grid items-center gap-x-16 gap-y-8 ${aside ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]' : ''}`}
      >
        <div className="grid gap-5 lg:gap-6">
          <h1
            className={`font-semibold tracking-tight ${aside ? 'text-[30px] leading-9 lg:text-[44px] lg:leading-12' : 'text-[26px] leading-8'}`}
          >
            {sentences.map((sentence) => (
              <span key={sentence} className="block">
                {sentence}{' '}
              </span>
            ))}
          </h1>
          {children}
        </div>
        {aside}
      </div>
      {below && <div className="mt-9 lg:mt-14">{below}</div>}
    </main>
  );
}
