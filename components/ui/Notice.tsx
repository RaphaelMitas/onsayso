'use client';

import type { ReactNode } from 'react';
import { createContext, use, useRef, useState } from 'react';
import { DoneIcon } from './icons';

const SHOWN_MS = 5000;

const NoticeContext = createContext<(text: string) => void>(() => {});

export const useNotify = () => use(NoticeContext);

export function NoticeProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const notify = (next: string) => {
    clearTimeout(timer.current);
    setText(next);
    timer.current = setTimeout(() => setText(''), SHOWN_MS);
  };

  return (
    <NoticeContext value={notify}>
      {children}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-30 grid justify-items-center px-4 md:bottom-6"
      >
        {text && (
          <p className="flex items-center gap-2 rounded-lg bg-ink py-2 pr-4 pl-3 font-medium text-onink shadow-lg">
            <DoneIcon className="size-4" />
            {text}
          </p>
        )}
      </div>
    </NoticeContext>
  );
}
