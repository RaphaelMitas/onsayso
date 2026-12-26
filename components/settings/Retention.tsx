'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { dayMonth } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Button, ButtonLink } from '../ui/Button';
import { TextField } from '../ui/Fields';
import { Hint, Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';

export function RetentionNote() {
  const { me } = useViewer();
  const facts = useQuery(api.settings.whatWeStore);
  const update = useMutation(api.settings.update);
  const { run, pending, problem } = useRun();
  if (!facts?.retentionCut) return null;
  const { retentionDays, retentionCut } = facts;
  const keep = () =>
    run(async () => {
      await update({ retentionDays });
      notify(`Activity is still kept for ${plural(retentionDays, 'day', 'days')}`);
    });
  return (
    <Hint>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-64">
          <span className="font-medium">
            From {dayMonth(retentionCut.at)}, people’s activity is kept for {plural(retentionCut.days, 'day', 'days')}{' '}
            instead of {retentionDays}.
          </span>{' '}
          Everything older is deleted then.
        </p>
        {me.isAdmin && (
          <Button pending={pending} onClick={() => void keep()}>
            Keep {plural(retentionDays, 'day', 'days')}
          </Button>
        )}
      </div>
      <Problem>{problem}</Problem>
    </Hint>
  );
}

export function Retention({ days }: { days: number }) {
  const update = useMutation(api.settings.update);
  const { run, pending, problem } = useRun();
  const [text, setText] = useState(String(days));
  const isShorter = Number(text) < days;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await update({ retentionDays: Number(text) });
      notify(isShorter ? 'Announced. It starts in 7 days' : 'Saved');
    });
  };
  return (
    <Section
      title="How long records are kept"
      note="People’s activity is deleted after this many days. A shorter time starts 7 days after you save it, so everyone can see it coming. Until then you can undo it."
      aside={<ButtonLink href="/what-we-store">What we store</ButtonLink>}
    >
      <form onSubmit={submit} className="grid gap-3">
        <div className="flex items-start gap-2">
          <div className="w-28">
            <TextField label="Days" type="number" min={1} max={365} value={text} onValueChange={setText} required />
          </div>
          <Button type="submit" pending={pending} disabled={text === String(days)} className="mt-6.75 min-h-9">
            Save
          </Button>
        </div>
        <Problem>{problem}</Problem>
        <RetentionNote />
      </form>
    </Section>
  );
}
