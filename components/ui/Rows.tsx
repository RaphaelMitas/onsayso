import Link from 'next/link';
import type { ReactNode } from 'react';

export function Rows({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <ul aria-label={label} className="divide-y divide-line border-y border-line">
      {children}
    </ul>
  );
}

type RowProps = {
  mark?: ReactNode;
  title: ReactNode;
  tag?: ReactNode;
  href?: string;
  meta?: ReactNode;
  aside?: ReactNode;
  stacked?: boolean;
  children?: ReactNode;
};

export function Row({ mark, title, tag, href, meta, aside, stacked = false, children }: RowProps) {
  return (
    <li
      className={`relative py-3 ${href ? 'before:absolute before:-inset-x-3 before:inset-y-0 before:rounded-lg before:transition-colors hover:before:bg-fill/70 max-md:before:hidden' : ''}`}
    >
      <div className="relative flex flex-wrap items-center gap-x-3 gap-y-2.5">
        {mark}
        <div className="min-w-0 flex-1 basis-44">
          <div className="flex flex-wrap items-center gap-x-2">
            {href ? (
              <Link href={href} className="font-medium wrap-anywhere after:absolute after:-inset-y-3 after:inset-x-0">
                {title}
              </Link>
            ) : (
              <span className="font-medium wrap-anywhere">{title}</span>
            )}
            {tag}
          </div>
          {meta && <div className="text-soft wrap-anywhere">{meta}</div>}
        </div>
        {aside && (
          <div className={`relative flex flex-wrap items-center gap-2 ${stacked ? 'max-sm:w-full' : ''}`}>{aside}</div>
        )}
      </div>
      {children}
    </li>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="border-y border-line py-5 text-soft">{children}</p>;
}

export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-md bg-fill px-1.5 py-px text-xs leading-4.5 font-medium whitespace-nowrap text-soft">
      {children}
    </span>
  );
}
