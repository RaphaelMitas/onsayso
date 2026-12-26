'use client';

import { useMutation, useQuery } from 'convex/react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { dayOf, lastDays, timesOf } from '@/lib/dates';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import type { ToolDetails } from '../tools/WhyChain';
import { Button } from '../ui/Button';
import { DateRange } from '../ui/DateRange';
import { ConfirmDialog } from '../ui/Dialog';
import { TextArea, TextField } from '../ui/Fields';
import { Section } from '../ui/Page';

const MAX_DAYS = 7;

export function ToolSearch({ tool }: { tool: ToolDetails }) {
  const [open, setOpen] = useState(false);
  return (
    <Section
      title={`What happened in ${tool.name}`}
      note="When something went wrong, find who did it, for example by a number. Everyone you find sees that you looked, and why."
      aside={<Button onClick={() => setOpen(true)}>Look into it</Button>}
    >
      {open && <SearchDialog tool={tool} onClose={() => setOpen(false)} />}
    </Section>
  );
}

function SearchDialog({ tool, onClose }: { tool: ToolDetails; onClose: () => void }) {
  const search = useMutation(api.searches.open);
  const guardian = useQuery(api.settings.whatWeStore)?.guardian;
  const router = useRouter();
  const now = useNow();
  const { run, ...state } = useRun();
  const [words, setWords] = useState('');
  const [days, setDays] = useState(() => lastDays(MAX_DAYS, now));
  const [reason, setReason] = useState('');
  return (
    <ConfirmDialog
      title={`What happened in ${tool.name}?`}
      confirm={guardian ? `Ask ${guardian}` : 'Show what happened'}
      disabled={!words.trim() || !reason.trim()}
      onConfirm={() =>
        run(async () => {
          const searchId = await search({ toolId: tool.id, ...timesOf(days), words, reason });
          router.push(`/activity/search/${searchId}`);
        })
      }
      onClose={onClose}
      {...state}
    >
      <TextField
        label="What to look for"
        hint="A number or words that were part of the action, for example a ride number."
        value={words}
        onValueChange={setWords}
        maxLength={100}
        autoFocus
        required
      />
      <DateRange label="Which days, at most 7" value={days} latest={dayOf(now)} maxDays={MAX_DAYS} onChange={setDays} />
      <TextArea
        label="Why do you need to know?"
        hint={
          guardian
            ? `${guardian} has to agree first. Everyone you find sees your name and this reason.`
            : 'Everyone you find sees your name and this reason. The answer stays open for 30 minutes.'
        }
        value={reason}
        onValueChange={setReason}
        maxLength={300}
        rows={2}
        required
      />
    </ConfirmDialog>
  );
}
