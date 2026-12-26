'use client';

import {
  Pagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
} from '@ui-sdk/react/pagination';
import { buttonClass } from './Button';
import { BackIcon, NextIcon } from './icons';

type PagerProps = { label: string; page: number; pages: number; onChange: (page: number) => void };

export function Pager({ label, page, pages, onChange }: PagerProps) {
  if (pages < 2) return null;
  return (
    <Pagination aria-label={label} page={page} pageCount={pages} onPageChange={(next) => onChange(next)}>
      <PaginationList className="flex items-center gap-1 max-sm:justify-between">
        {({ items }) => (
          <>
            <PaginationItem className="sm:mr-auto">
              <PaginationPrevious className={buttonClass()}>
                <BackIcon className="size-4" />
                Previous
              </PaginationPrevious>
            </PaginationItem>
            <PaginationItem aria-live="polite" className="text-soft tabular-nums sm:sr-only">
              Page {page} of {pages}
            </PaginationItem>
            {items.map((item) => (
              <PaginationItem key={item} className="max-sm:hidden">
                {typeof item === 'number' ? (
                  <PaginationLink
                    page={item}
                    aria-label={`Page ${item}`}
                    className={buttonClass('quiet', 'min-w-8.5 px-1! tabular-nums data-current:bg-fill')}
                  />
                ) : (
                  <PaginationEllipsis className="grid w-8.5 place-items-center text-soft" />
                )}
              </PaginationItem>
            ))}
            <PaginationItem className="sm:ml-auto">
              <PaginationNext className={buttonClass()}>
                Next
                <NextIcon className="size-4" />
              </PaginationNext>
            </PaginationItem>
          </>
        )}
      </PaginationList>
    </Pagination>
  );
}
