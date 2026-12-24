'use client';

import type { FormEvent, ReactNode } from 'react';
import { useId } from 'react';
import { Button, IconButton } from './Button';
import { CloseIcon } from './icons';
import { Problem } from './Message';

function openModal(node: HTMLDialogElement) {
  node.showModal();
  return () => node.close();
}

type DialogProps = { title: string; mark?: ReactNode; onClose: () => void; children: ReactNode };

export function Dialog({ title, mark, onClose, children }: DialogProps) {
  const titleId = useId();
  return (
    <dialog
      ref={openModal}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-auto max-h-[min(88dvh,44rem)] w-full max-w-lg overflow-y-auto rounded-xl border border-line bg-raised text-ink shadow-2xl max-md:mb-0 max-md:max-w-none max-md:rounded-b-none md:w-[calc(100%-2rem)]"
    >
      <div className="relative grid gap-4 p-5 max-md:pb-8">
        <div className="flex items-center gap-3 pr-9">
          {mark}
          <h2 id={titleId} className="min-w-0 text-[17px] leading-6 font-semibold tracking-tight wrap-anywhere">
            {title}
          </h2>
        </div>
        {children}
        <IconButton label="Close" onClick={onClose} className="absolute top-[15px] right-3 max-md:top-2.5">
          <CloseIcon />
        </IconButton>
      </div>
    </dialog>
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
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
};

export function ConfirmDialog({
  title,
  mark,
  confirm,
  danger,
  disabled,
  pending,
  problem,
  cancel = 'Cancel',
  onConfirm,
  onClose,
  children,
}: ConfirmProps) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onConfirm();
  };
  return (
    <Dialog title={title} mark={mark} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        {children}
        <Problem>{problem}</Problem>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button type="submit" look={danger ? 'danger' : 'primary'} disabled={disabled} pending={pending}>
            {confirm}
          </Button>
          <Button onClick={onClose}>{cancel}</Button>
        </div>
      </form>
    </Dialog>
  );
}
