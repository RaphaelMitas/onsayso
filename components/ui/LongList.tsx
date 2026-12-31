'use client';

import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import { matches } from '@/convex/lib/matching';
import { SearchField } from './Fields';
import { Pager } from './Pager';
import { Empty } from './Rows';

const PAGE_SIZE = 20;
export const WORTH_SEARCHING = 8;

type PagedProps<T> = { label: string; items: T[]; size?: number; children: (shown: T[]) => ReactNode };

export function Paged<T>({ label, items, size = PAGE_SIZE, children }: PagedProps<T>) {
  const [page, setPage] = useState(1);
  const top = useRef<HTMLDivElement>(null);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const shownPage = Math.min(page, pages);
  const turnTo = (next: number) => {
    setPage(next);
    top.current?.scrollIntoView({ block: 'start' });
  };
  return (
    <div ref={top} className="grid scroll-mt-6 grid-cols-1 gap-3">
      {children(items.slice((shownPage - 1) * size, shownPage * size))}
      <Pager label={label} page={shownPage} pages={pages} onChange={turnTo} />
    </div>
  );
}

type LongListProps<T> = PagedProps<T> & { search: string; read: (item: T) => string };

export function LongList<T>({ search, read, items, ...props }: LongListProps<T>) {
  const [text, setText] = useState('');
  const found = items.filter((item) => matches(text, read(item)));
  return (
    <div className="grid grid-cols-1 gap-3">
      {items.length > WORTH_SEARCHING && <SearchField label={search} value={text} onValueChange={setText} />}
      {items.length > 0 && found.length === 0 ? (
        <Empty>Nothing matches “{text.trim()}”.</Empty>
      ) : (
        <Paged key={text} items={found} {...props} />
      )}
    </div>
  );
}
