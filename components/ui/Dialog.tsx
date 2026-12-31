'use client';

import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogTitle,
} from '@ui-sdk/react/alert-dialog';
import { Dialog as BaseDialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from '@ui-sdk/react/dialog';
import type { FormEvent, ReactNode } from 'react';
import { useCallback, useRef, useState } from 'react';
import { useIsWide } from '@/lib/useIsWide';
import { Button, IconButton } from './Button';
import { CloseIcon } from './icons';
import { Problem } from './Message';

const task = {
  Root: BaseDialog,
  Backdrop: DialogBackdrop,
  Content: DialogContent,
  Title: DialogTitle,
  Close: DialogClose,
};
const question = {
  Root: AlertDialog,
  Backdrop: AlertDialogBackdrop,
  Content: AlertDialogContent,
  Title: AlertDialogTitle,
  Close: AlertDialogClose,
};

const FIELD = 'input:not([type=hidden], [disabled]), textarea, [role=radio][aria-checked=true]';
const FIRST = '[data-first]';
const MAIN = 'button[data-main]';

let opener: HTMLElement | null = null;
let openedAt = '';

function noteOpener() {
  const focused = document.activeElement;
  if (!(focused instanceof HTMLElement)) return false;
  const isNextStep = focused.matches('[role=dialog] *, [role=alertdialog] *');
  if (!isNextStep) {
    opener = focused.matches('body, h1') ? null : focused;
    openedAt = window.location.pathname;
  }
  return isNextStep;
}

export function endAtTitle() {
  opener = null;
}

function whereItStarted() {
  const isStillThere = opener?.isConnected && window.location.pathname === openedAt;
  return isStillThere ? opener : document.querySelector('h1');
}

function firstStep(content: HTMLElement | null, opensKeyboard: boolean) {
  const field = content?.querySelector<HTMLElement>(FIRST) ?? content?.querySelector<HTMLElement>(FIELD);
  const typesOnGlass = window.matchMedia('(pointer: coarse)').matches && field?.matches('input, textarea');
  if (field && (opensKeyboard || !typesOnGlass)) return field;
  return (!field && content?.querySelector<HTMLElement>(MAIN)) || content;
}

type DialogProps = {
  title: string;
  mark?: ReactNode;
  opensKeyboard?: boolean;
  onClose: () => void;
  children: ReactNode;
};
type FrameProps = DialogProps & {
  parts: typeof task | typeof question;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function Dialog(props: DialogProps) {
  const [open, setOpen] = useState(noteOpener);
  return <Frame parts={task} open={open} onOpenChange={setOpen} {...props} />;
}

function Frame({ parts, open, onOpenChange, title, mark, opensKeyboard = false, onClose, children }: FrameProps) {
  const content = useRef<HTMLDivElement>(null);
  const isWide = useIsWide();
  const openOnMount = useCallback(() => onOpenChange(true), [onOpenChange]);
  return (
    <parts.Root
      open={open}
      onOpenChange={(next) => onOpenChange(next)}
      presentation={isWide ? 'dialog' : 'sheet'}
      onOpenChangeComplete={(isOpen) => isOpen || onClose()}
    >
      <span ref={openOnMount} hidden />
      <parts.Backdrop className="fixed inset-0 bg-shade transition-opacity data-ending-style:opacity-0 data-starting-style:opacity-0" />
      <parts.Content
        ref={content}
        initialFocus={parts === question ? 'auto' : () => firstStep(content.current, opensKeyboard)}
        finalFocus={whereItStarted}
        className="m-auto flex h-fit max-h-[min(88dvh,44rem)] w-full max-w-lg flex-col rounded-xl border border-line bg-raised text-ink shadow-2xl not-data-[presentation=sheet]:fixed not-data-[presentation=sheet]:inset-0 not-data-[presentation=sheet]:transition-[opacity,translate,scale] not-data-[presentation=sheet]:duration-200 not-data-[presentation=sheet]:data-ending-style:translate-y-3 not-data-[presentation=sheet]:data-ending-style:opacity-0 not-data-[presentation=sheet]:data-starting-style:translate-y-3 not-data-[presentation=sheet]:data-starting-style:opacity-0 max-md:mb-0 max-md:max-w-none max-md:rounded-b-none md:w-[calc(100%-2rem)]"
      >
        <div className="relative grid min-h-0 gap-4 overflow-y-auto p-5 max-md:pb-8">
          <div className="flex items-center gap-3 pr-9">
            {mark}
            <parts.Title className="min-w-0 text-[17px] leading-6 font-semibold tracking-tight wrap-anywhere">
              {title}
            </parts.Title>
          </div>
          {children}
          <parts.Close
            render={
              <IconButton label="Close" className="absolute top-[15px] right-3 max-md:top-2.5">
                <CloseIcon />
              </IconButton>
            }
          />
        </div>
      </parts.Content>
    </parts.Root>
  );
}

type ConfirmProps = {
  title: string;
  mark?: ReactNode;
  confirm: string;
  danger?: boolean;
  disabled?: boolean;
  pending: boolean;
  problem: string | null;
  cancel?: string;
  onConfirm: () => void | Promise<boolean>;
  onClose: () => void;
  children?: ReactNode;
};

export function ConfirmDialog({
  title,
  mark,
  confirm,
  danger = false,
  disabled,
  pending,
  problem,
  cancel = 'Cancel',
  onConfirm,
  onClose,
  children,
}: ConfirmProps) {
  const [open, setOpen] = useState(noteOpener);
  const [parts] = useState(danger ? question : task);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!open || disabled || pending) return;
    if (await onConfirm()) setOpen(false);
  };
  return (
    <Frame parts={parts} open={open} onOpenChange={setOpen} title={title} mark={mark} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)} className="grid gap-4">
        {children}
        <Problem>{problem}</Problem>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            type="submit"
            look={danger ? 'danger' : 'primary'}
            disabled={disabled}
            pending={pending}
            focusableWhenDisabled
          >
            {confirm}
          </Button>
          <parts.Close render={<Button>{cancel}</Button>} />
        </div>
      </form>
    </Frame>
  );
}
