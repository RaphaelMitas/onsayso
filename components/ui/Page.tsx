'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { focusNewPage, focusOnMount } from '@/lib/focusOnMount';
import { PageTitle } from '../checks/Waiting';
import { ButtonLink } from './Button';
import { BackIcon } from './icons';

type PageProps = {
  title: string;
  tabTitle?: string;
  mark?: ReactNode;
  intro?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
  wide?: boolean;
  focusTitle?: boolean;
  children: ReactNode;
};

export function Page({
  title,
  tabTitle = title,
  mark,
  intro,
  actions,
  back,
  wide = false,
  focusTitle = false,
  children,
}: PageProps) {
  return (
    <div className={`mx-auto px-4 pt-6 pb-16 md:px-8 md:pt-9 print:py-0 ${wide ? 'max-w-6xl' : 'max-w-3xl'}`}>
      <PageTitle title={tabTitle} />
      {back && <BackLink {...back} />}
      <header className="mb-7 flex print:mb-4 flex-wrap items-start gap-x-4 gap-y-4">
        {mark}
        <div className={`min-w-0 flex-1 ${intro ? 'basis-60' : 'basis-36'}`}>
          <h1
            tabIndex={-1}
            ref={focusTitle ? focusOnMount : focusNewPage}
            className="text-[22px] leading-7 font-semibold tracking-tight wrap-anywhere"
          >
            {title}
          </h1>
          {intro && <div className="mt-1 max-w-prose text-soft">{intro}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <div className="grid gap-9">{children}</div>
    </div>
  );
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="mb-3 -ml-1.5 inline-flex items-center gap-1 rounded-md py-1 pr-2 text-soft hover:text-ink max-md:min-h-11 print:hidden"
    >
      <BackIcon className="size-4" />
      {label}
    </Link>
  );
}

type SectionProps = { title: string; note?: ReactNode; aside?: ReactNode; children: ReactNode };

export function Section({ title, note, aside, children }: SectionProps) {
  return (
    <section className="min-w-0">
      <div className="mb-2.5 flex print:mb-1 flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {note && <p className="mt-0.5 max-w-prose text-soft">{note}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Missing({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Page title={title} intro={children}>
      <ButtonLink href="/" className="justify-self-start">
        Go to tools
      </ButtonLink>
    </Page>
  );
}

export function PageLoading({ title }: { title?: string }) {
  return (
    <div className="mx-auto max-w-3xl px-4 pt-6 pb-16 md:px-8 md:pt-9">
      <div className="mb-7 h-7 text-[22px] leading-7 font-semibold tracking-tight" aria-hidden="true">
        {title ?? <span className="block h-6 w-44 animate-pulse rounded-md bg-fill" />}
      </div>
      <RowsLoading />
    </div>
  );
}

export function RowsLoading({ count = 4 }: { count?: number }) {
  return (
    <div role="status" className="animate-pulse divide-y divide-line border-y border-line">
      <span className="sr-only">Loading</span>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-3 py-3">
          <div className="size-8.5 rounded-lg bg-fill" />
          <div className="grid flex-1 gap-2">
            <div className="h-3 w-36 rounded bg-fill" />
            <div className="h-2.5 w-56 max-w-full rounded bg-fill" />
          </div>
        </div>
      ))}
    </div>
  );
}
