'use client';

import { useState } from 'react';
import { useRun } from '@/lib/useRun';
import { ConfirmDialog } from '../ui/Dialog';
import { TextArea } from '../ui/Fields';

type NoteDialogProps = {
  title: string;
  label: string;
  hint: string;
  start?: string;
  required?: boolean;
  confirm: (text: string) => string;
  onSend: (text: string) => Promise<void>;
  onClose: () => void;
};

export function NoteDialog({
  title,
  label,
  hint,
  start = '',
  required = false,
  confirm,
  onSend,
  onClose,
}: NoteDialogProps) {
  const [text, setText] = useState(start);
  const { run, ...state } = useRun();
  return (
    <ConfirmDialog
      title={title}
      confirm={confirm(text.trim())}
      disabled={required && !text.trim()}
      onConfirm={() => run(async () => await onSend(text.trim()))}
      onClose={onClose}
      {...state}
    >
      <TextArea
        label={label}
        hint={hint}
        value={text}
        onValueChange={setText}
        maxLength={500}
        required={required}
        autoFocus
      />
    </ConfirmDialog>
  );
}
