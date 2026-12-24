'use client';

import Link from 'next/link';
import type { ComponentProps, MouseEvent } from 'react';

const looks = {
  primary: 'border-ink bg-ink text-onink hover:opacity-85',
  secondary: 'border-edge bg-raised hover:bg-fill',
  danger: 'border-edge bg-raised text-no hover:border-no',
  quiet: 'border-transparent hover:bg-fill',
};

type Look = keyof typeof looks;

export function buttonClass(look: Look = 'secondary', className = '') {
  return `inline-flex min-h-8.5 max-md:min-h-11 pointer-coarse:min-h-11 items-center justify-center gap-1.5 rounded-lg border px-3 py-1 text-center font-medium transition-colors ${looks[look]} ${className}`;
}

type ButtonProps = ComponentProps<'button'> & { look?: Look; pending?: boolean };

export function Button({ look, pending = false, className, type = 'button', onClick, ...props }: ButtonProps) {
  const press = (event: MouseEvent<HTMLButtonElement>) => {
    if (pending) event.preventDefault();
    else onClick?.(event);
  };
  return (
    <button
      type={type}
      aria-disabled={pending || undefined}
      onClick={press}
      className={buttonClass(
        look,
        `disabled:cursor-not-allowed disabled:opacity-45 aria-disabled:cursor-progress aria-disabled:opacity-60 ${className ?? ''}`,
      )}
      {...props}
    />
  );
}

export function ButtonLink({ look, className, ...props }: ComponentProps<typeof Link> & { look?: Look }) {
  return <Link className={buttonClass(look, className)} {...props} />;
}

export function IconButton({ label, className = '', ...props }: ComponentProps<'button'> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`grid size-8.5 flex-none place-items-center rounded-lg text-soft hover:bg-fill hover:text-ink max-md:size-11 pointer-coarse:size-11 ${className}`}
      {...props}
    />
  );
}
