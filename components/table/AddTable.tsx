'use client';

import { useMutation } from 'convex/react';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { demoTable } from '@/convex/lib/demoCompany';
import { MAX_NAME, MAX_PURPOSE, tableProblem } from '@/convex/lib/table';
import { useRun } from '@/lib/useRun';
import { upperFirst } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { TextField } from '../ui/Fields';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { DraftPreview } from './DraftPreview';
import { useDraft } from './draft';
import { PasteBox } from './PasteBox';

export function AddTable() {
  const { company } = useViewer();
  const add = useMutation(api.tables.add);
  const router = useRouter();
  const { run, pending, problem } = useRun();
  const { start, current } = useDraft();
  const [typed, setName] = useState('');
  const [description, setDescription] = useState('');

  if (!current) {
    return (
      <PasteBox
        example={company.isDemo ? demoTable : undefined}
        onRead={(text, fileName) => {
          const { headingRow, lines } = start(text);
          setName(upperFirst(headingRow ? lines[0] : fileName).slice(0, MAX_NAME));
        }}
      />
    );
  }

  const name = typed.trim();
  const wrong = tableProblem(current.table);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const { slug } = await add({ name, description, ...current.table });
      router.push(`/tools/${slug}`);
      notify(`${name} is ready for your AI apps`);
    });
  };

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-7">
      <DraftPreview draft={current} />
      <div className="grid max-w-lg gap-4">
        <TextField
          label="What is it called?"
          value={typed}
          onValueChange={setName}
          maxLength={MAX_NAME}
          autoFocus
          required
        />
        <TextField
          label="What is it for? (optional)"
          hint="Colleagues can find these two and ask you for the table. They don’t see headings or cells."
          value={description}
          onValueChange={setDescription}
          maxLength={MAX_PURPOSE}
        />
      </div>
      <div className="grid gap-2">
        <Problem>{wrong ?? problem}</Problem>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" look="primary" pending={pending} disabled={!name || wrong !== null}>
            Add {name || 'the table'}
          </Button>
          <span className="min-w-0 flex-1 basis-60 text-soft">
            Only you get it. Your AI apps look things up in it, and ask you before they change a cell.
          </span>
        </div>
      </div>
    </form>
  );
}
