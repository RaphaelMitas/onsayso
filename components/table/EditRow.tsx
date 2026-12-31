'use client';

import { useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { MAX_CELL } from '@/convex/lib/table';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { TextArea, TextField } from '../ui/Fields';
import { notify } from '../ui/Notice';

export type TableContent = NonNullable<FunctionReturnType<typeof api.tables.get>>;
export type Editing = { row: TableContent['rows'][number] | null; column: number };

type EditRowProps = Editing & { toolId: Id<'tools'>; content: TableContent; onClose: () => void };

export function EditRow({ toolId, content, row, column, onClose }: EditRowProps) {
  const edit = useMutation(api.tables.edit);
  const { run, ...state } = useRun();
  const { columns, naming } = content;
  const [seen] = useState(row?.cells ?? null);
  const [cells, setCells] = useState(seen ?? columns.map(() => ''));
  const [isDeleting, setIsDeleting] = useState(false);
  const name = seen?.[naming] || 'this row';
  const save = (next: string[] | null, saved: string) =>
    run(async () => {
      await edit({ toolId, rowId: row?.id ?? null, seen, cells: next });
      notify(saved);
    });

  if (isDeleting) {
    return (
      <ConfirmDialog
        key="delete"
        title={`Delete ${name}?`}
        confirm="Delete the row"
        danger
        onConfirm={() => save(null, 'The row is deleted')}
        onClose={onClose}
        {...state}
      >
        <p>The row is gone for everyone who has this table.</p>
      </ConfirmDialog>
    );
  }
  return (
    <ConfirmDialog
      title={seen ? name : 'Add a row'}
      confirm={seen ? 'Save' : 'Add the row'}
      disabled={!cells[naming].trim() || cells.every((cell, index) => cell === seen?.[index])}
      onConfirm={() => save(cells, seen ? 'Saved' : 'The row is added')}
      onClose={onClose}
      {...state}
    >
      {columns.map((heading, index) => {
        const Field = seen?.[index].includes('\n') ? TextArea : TextField;
        return (
          <Field
            key={heading}
            label={heading}
            hint={seen && cells[index] !== seen[index] && `Now: ${seen[index] || 'empty'}`}
            value={cells[index]}
            onValueChange={(value) => setCells(cells.with(index, value))}
            maxLength={MAX_CELL}
            data-first={index === column ? '' : undefined}
          />
        );
      })}
      {seen && (
        <Button look="quiet" className="-ml-3 justify-self-start text-no" onClick={() => setIsDeleting(true)}>
          Delete this row
        </Button>
      )}
    </ConfirmDialog>
  );
}
