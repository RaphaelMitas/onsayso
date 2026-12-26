'use client';

import { Toast, ToastAction, toast, ToastRegion, ToastTitle } from '@ui-sdk/react/toast';
import { DoneIcon } from './icons';

type NoticeAction = { label: string; onAction: () => void };

const WITH_ACTION_MS = 10_000;

export const notify = (text: string, action?: NoticeAction) =>
  void toast.success(text, { id: 'notice', action, duration: action && WITH_ACTION_MS });

export function Notices() {
  return (
    <ToastRegion align="center" className="bottom-20 max-w-[calc(100%-2rem)] md:bottom-6">
      {() => (
        <Toast className="flex items-center gap-2 rounded-lg bg-ink py-2 pr-4 pl-3 font-medium text-onink shadow-lg transition-[opacity,translate] duration-200 select-none data-ending-style:opacity-0 data-starting-style:translate-y-3 data-starting-style:opacity-0 data-swiping:transition-none">
          <DoneIcon className="size-4" />
          <ToastTitle />
          <ToastAction className="-my-0.5 -mr-2 min-h-8.5 rounded-md px-2.5 font-semibold underline underline-offset-3 empty:hidden max-md:min-h-11" />
        </Toast>
      )}
    </ToastRegion>
  );
}
