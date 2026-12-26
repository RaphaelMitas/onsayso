'use client';

import { useMutation } from 'convex/react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { TextArea } from '../ui/Fields';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';
import type { ToolDetails } from './WhyChain';

export function FindWords({ tool }: { tool: ToolDetails }) {
  const describe = useMutation(api.find.describe);
  const { run, pending, problem } = useRun();
  const saved = tool.examples.join('\n');
  const [words, setWords] = useState(tool.words);
  const [examples, setExamples] = useState(saved);
  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await describe({ toolId: tool.id, words, examples: examples.split('\n') });
      notify('Saved');
    });
  };
  return (
    <Section title="How people find it">
      <form onSubmit={save} className="grid max-w-lg gap-4">
        <TextArea
          label="Other words for it"
          hint="What people type when they don’t know the name, for example “money back”. Separate them with commas."
          rows={2}
          maxLength={300}
          value={words}
          onValueChange={setWords}
        />
        <TextArea
          label="Example requests"
          hint="Up to three, one per line. People copy them into their AI app."
          value={examples}
          onValueChange={setExamples}
        />
        <Problem>{problem}</Problem>
        <Button
          type="submit"
          className="justify-self-start"
          pending={pending}
          disabled={words === tool.words && examples === saved}
        >
          Save
        </Button>
      </form>
    </Section>
  );
}
