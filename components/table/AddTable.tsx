'use client';

import { useMutation } from 'convex/react';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { demoTable } from '@/convex/lib/demoCompany';
import { tableProblem } from '@/convex/lib/table';
import { useRun } from '@/lib/useRun';
import { upperFirst } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { Choices } from '../ui/Choices';
import { TextField } from '../ui/Fields';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { DraftPreview } from './DraftPreview';
import { useDraft } from './draft';
import { PasteBox } from './PasteBox';

export function AddTable() {
  const { me, company } = useViewer();
  const add = useMutation(api.tables.add);
  const router = useRouter();
  const { run, pending, problem } = useRun();
  const { start, current } = useDraft();
  const [typed, setName] = useState('');
  const [may, setMay] = useState<'look' | 'change'>('look');

  if (!current) {
    return (
      <PasteBox
        example={company.isDemo ? demoTable : undefined}
        onRead={(text, name) => {
          start(text);
          setName(upperFirst(name));
        }}
      />
    );
  }

  const name = typed.trim();
  const wrong = tableProblem(current.table);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const { slug } = await add({ name, canChange: may === 'change', ...current.table });
      router.push(`/tools/${slug}`);
      notify(`${name} is ready for your AI apps`);
    });
  };

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-7">
      <DraftPreview draft={current} />
      <div className="max-w-lg">
        <TextField
          label="What is it called?"
          hint="The name people use for it, for example Price list. AI apps find it by this name."
          value={typed}
          onValueChange={setName}
          maxLength={60}
          autoFocus
          required
        />
      </div>
      <Choices<'look' | 'change'>
        legend="What may AI apps do with it?"
        value={may}
        onChange={setMay}
        options={[
          { value: 'look', label: 'Only look things up', detail: 'You can allow changes later, under Actions.' },
          {
            value: 'change',
            label: 'Also change cells and add rows',
            detail: 'Each time, the person sees the old and the new value and has to say yes first.',
          },
        ]}
      />
      <div className="grid gap-2">
        <Problem>{wrong ?? problem}</Problem>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" look="primary" pending={pending} disabled={!name || wrong !== null}>
            Add {name || 'the table'}
          </Button>
          <span className="text-soft">
            {me.isAdmin
              ? 'Only you get it. Then you decide who else does.'
              : 'Only you get it. Then you open it for others by name.'}
          </span>
        </div>
      </div>
    </form>
  );
}
