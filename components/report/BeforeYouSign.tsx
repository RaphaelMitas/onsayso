import type { ReactNode } from 'react';
import { beforeYouSign } from '@/lib/beforeYouSign';

export function BeforeYouSign({ children }: { children: ReactNode }) {
  return (
    <p className="max-w-prose print:max-w-none text-soft">
      {children}{' '}
      <a href={beforeYouSign} className="font-medium text-ink underline underline-offset-3">
        Before you sign
      </a>
      <span className="hidden print:inline"> ({beforeYouSign})</span>
    </p>
  );
}
