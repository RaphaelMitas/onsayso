'use client';

import type { ReactNode } from 'react';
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
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
};

export function ConfirmDialog({ confirm, danger, disabled, pending, problem, onConfirm, ...props }: ConfirmProps) {
  return (
    <Dialog title={props.title} mark={props.mark} onClose={props.onClose}>
      {props.children}
      <Problem>{problem}</Problem>
      <div className="flex flex-wrap gap-2 pt-1">
        <Button look={danger ? 'danger' : 'primary'} disabled={disabled} pending={pending} onClick={onConfirm}>
          {confirm}
        </Button>
        <Button onClick={props.onClose}>Cancel</Button>
      </div>
    </Dialog>
  );
}
