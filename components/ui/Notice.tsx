'use client';

import { Toast, toast, ToastRegion, ToastTitle } from '@ui-sdk/react/toast';
import { DoneIcon } from './icons';

export const notify = (text: string) => void toast.success(text, { id: 'notice' });

export function Notices() {
  return (
    <ToastRegion
      align="center"
      className="bottom-20 in-[body:has([data-decision-bar])]:max-md:bottom-50 max-w-[calc(100%-2rem)] md:bottom-6"
    >
      {() => (
        <Toast className="flex items-center gap-2 rounded-lg bg-ink py-2 pr-4 pl-3 font-medium text-onink shadow-lg transition-[opacity,translate] duration-200 select-none data-ending-style:opacity-0 data-starting-style:translate-y-3 data-starting-style:opacity-0 data-swiping:transition-none">
          <DoneIcon className="size-4" />
          <ToastTitle />
        </Toast>
      )}
    </ToastRegion>
  );
}
