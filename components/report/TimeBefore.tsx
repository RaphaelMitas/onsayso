'use client';

import { useMutation } from 'convex/react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { TextField } from '../ui/Fields';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';

export function TimeBefore({ before }: { before: string | null }) {
  const save = useMutation(api.report.saveBefore);
  const { run, pending, problem } = useRun();
  const [text, setText] = useState(before ?? '');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await save({ text });
      notify('Saved');
    });
  };
  return (
    <form onSubmit={submit} className="grid max-w-lg gap-3 print:hidden">
      <TextField
        label="How long did a request take before?"
        hint="In your own words. The page shows it as your statement, not as something counted here."
        value={text}
        onValueChange={setText}
        maxLength={120}
        placeholder="about 3 days, with a ticket to IT"
      />
      <Problem>{problem}</Problem>
      <Button type="submit" pending={pending} disabled={text.trim() === (before ?? '')} className="justify-self-start">
        Save
      </Button>
    </form>
  );
}
