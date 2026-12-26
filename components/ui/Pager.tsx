import { Button } from './Button';
import { BackIcon, NextIcon } from './icons';

type PagerProps = { label: string; page: number; pages: number; onChange: (page: number) => void };

export function Pager({ label, page, pages, onChange }: PagerProps) {
  if (pages < 2) return null;
  return (
    <nav aria-label={label} className="flex items-center justify-between gap-3">
      <Button disabled={page === 1} onClick={() => onChange(page - 1)}>
        <BackIcon className="size-4" />
        Previous
      </Button>
      <span aria-live="polite" className="text-soft tabular-nums">
        Page {page} of {pages}
      </span>
      <Button disabled={page === pages} onClick={() => onChange(page + 1)}>
        Next
        <NextIcon className="size-4" />
      </Button>
    </nav>
  );
}
