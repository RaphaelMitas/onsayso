'use client';

import { Toast, toast, ToastAction, ToastRegion, ToastTitle } from '@ui-sdk/react/toast';
import Link from 'next/link';
import { DoneIcon } from './icons';

const WITH_BUTTON_MS = 10_000;

type NoticeButton = { label: string; href: string } | { label: string; onAction: () => unknown };

export function notify(text: string, button?: NoticeButton) {
  const action =
    button && 'onAction' in button ? { label: button.label, onAction: () => void button.onAction() } : button;
  toast.success(text, { id: 'notice', action, duration: button && WITH_BUTTON_MS });
}

export function notifyProblem(text: string) {
  toast.error(text, { id: 'notice', duration: WITH_BUTTON_MS });
}

export function Notices() {
  return (
    <ToastRegion
      align="center"
      className="bottom-20 in-[body:has([data-decision-bar])]:max-md:bottom-50 w-[calc(100%-2rem)] md:bottom-6 md:w-auto md:max-w-xl"
    >
      {({ action }) => (
        <Toast className="flex items-center gap-x-2 gap-y-2.5 max-md:w-full max-md:has-[[data-slot=toast-action]]:flex-wrap rounded-lg bg-ink py-2 pr-4 pl-3 font-medium max-md:py-2.5 text-onink shadow-lg transition-[opacity,translate] duration-200 select-none has-[[data-slot=toast-action]]:pr-2 data-ending-style:opacity-0 data-starting-style:translate-y-3 data-starting-style:opacity-0 data-swiping:transition-none">
          <DoneIcon className="size-4 flex-none in-data-[type=error]:hidden" />
          <ToastTitle className="min-w-0 flex-1 wrap-anywhere" />
          {action && (
            <ToastAction
              render={action.href ? <Link href={action.href} /> : undefined}
              className="inline-flex min-h-8 flex-none items-center justify-center max-md:w-full md:ml-2 whitespace-nowrap rounded-md border border-onink/35 px-2.5 transition-colors hover:bg-onink/15 max-md:min-h-11 data-pending:opacity-60"
            />
          )}
        </Toast>
      )}
    </ToastRegion>
  );
}
