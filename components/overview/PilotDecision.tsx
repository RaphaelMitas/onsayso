'use client';

import { useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Decision } from '@/convex/lib/describe';
import { decisionWords, peopleWords } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { joinWords, upperFirst } from '@/lib/words';
import { Button } from '../ui/Button';
import { Checkbox, Choices } from '../ui/Choices';
import { TextArea } from '../ui/Fields';
import { Problem } from '../ui/Message';

type Running = NonNullable<FunctionReturnType<typeof api.pilots.running>>;

function closeWords({ name, before, people }: Running['wouldClose'][number]) {
  if (people === 0) return `nobody loses ${name}`;
  const what = before ? `changing things in ${name}` : name;
  return `${peopleWords(people)} ${people === 1 ? 'loses' : 'lose'} ${what}`;
}

export function PilotDecision({ pilot: { groupName, wouldClose } }: { pilot: Running }) {
  const end = useMutation(api.pilots.end);
  const router = useRouter();
  const { run, pending, problem } = useRun();
  const [decision, setDecision] = useState<Decision | null>(null);
  const [words, setWords] = useState('');
  const [close, setClose] = useState(true);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!decision) return;
    void run(async () => router.replace(`/overview/pilot/${await end({ decision, words, close })}`));
  };
  return (
    <form onSubmit={submit} className="grid max-w-lg gap-5 print:hidden">
      <Choices<Decision>
        legend="What happens now?"
        value={decision}
        onChange={setDecision}
        options={[
          { value: 'goOn', label: upperFirst(decisionWords.goOn), detail: 'The tools stay open for this group.' },
          {
            value: 'change',
            label: upperFirst(decisionWords.change),
            detail: 'The tools stay open. You can start another pilot right away.',
          },
          { value: 'stop', label: upperFirst(decisionWords.stop), detail: 'You can close what the pilot opened.' },
        ]}
      />
      {decision === 'stop' &&
        (wouldClose.length > 0 ? (
          <label className="flex gap-3">
            <Checkbox checked={close} onChange={setClose} />
            <span>
              <span className="block font-medium">Close what the pilot opened for {groupName}</span>
              <span className="block text-soft">
                Then {joinWords(wouldClose.map(closeWords))}. Everything else stays as it is, also what someone changed
                since.
              </span>
            </span>
          </label>
        ) : (
          <p className="text-soft">There is nothing to close. The pilot opened nothing, or someone changed it since.</p>
        ))}
      <TextArea
        label="Why, in one sentence?"
        hint="It stays on this page and in “The last three months”, for everyone who can see that page."
        placeholder="Refunds take minutes now, and nobody lost track of who did what."
        value={words}
        onValueChange={setWords}
        maxLength={300}
        rows={2}
        required
      />
      <Problem>{problem}</Problem>
      <Button
        type="submit"
        look="primary"
        className="justify-self-start"
        pending={pending}
        disabled={!decision || !words.trim()}
      >
        End the pilot
      </Button>
    </form>
  );
}
