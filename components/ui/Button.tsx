'use client';

import { Button as BaseButton } from '@ui-sdk/react/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';
import Link from 'next/link';
import type { ComponentProps } from 'react';

const looks = {
  primary: 'border-ink bg-ink text-onink hover:opacity-85',
  secondary: 'border-edge bg-raised hover:bg-fill',
  danger: 'border-edge bg-raised text-no hover:border-no',
  quiet: 'border-transparent hover:bg-fill',
};

type Look = keyof typeof looks;

export function buttonClass(look: Look = 'secondary', className = '') {
  return `inline-flex min-h-8.5 max-md:min-h-11 pointer-coarse:min-h-11 items-center justify-center gap-1.5 rounded-lg border px-3 py-1 text-center font-medium transition-colors data-disabled:cursor-not-allowed data-disabled:opacity-45 ${looks[look]} ${className}`;
}

type BaseProps = Omit<ComponentProps<typeof BaseButton>, 'className'> & { className?: string };

type ButtonProps = BaseProps & { look?: Look; pending?: boolean };

export function Button({ look, pending = false, disabled, className, ...props }: ButtonProps) {
  return (
    <BaseButton
      disabled={disabled || pending}
      focusableWhenDisabled={pending}
      aria-busy={pending || undefined}
      data-main={look === 'primary' ? '' : undefined}
      className={buttonClass(look, `aria-busy:cursor-progress! aria-busy:opacity-60! ${className ?? ''}`)}
      {...props}
    />
  );
}

export function ButtonLink({ look, className, ...props }: ComponentProps<typeof Link> & { look?: Look }) {
  return <Link className={buttonClass(look, className)} {...props} />;
}

export function IconButton({ label, className = '', ...props }: BaseProps & { label: string }) {
  return (
    <Tooltip type="label">
      <TooltipTrigger
        render={
          <BaseButton
            focusableWhenDisabled
            className={`grid size-8.5 flex-none place-items-center rounded-lg text-soft hover:bg-fill hover:text-ink data-disabled:pointer-events-none data-disabled:opacity-30 max-md:size-11 pointer-coarse:size-11 ${className}`}
            {...props}
          />
        }
      />
      <TooltipContent className="origin-(--transform-origin) rounded-md bg-ink px-2 py-1 text-xs font-medium text-onink transition-[opacity,scale] duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-instant:transition-none data-starting-style:scale-95 data-starting-style:opacity-0">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
