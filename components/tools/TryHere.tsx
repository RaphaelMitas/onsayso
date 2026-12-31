'use client';

import { useAction } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { Select, TextField } from '../ui/Fields';
import { Problem } from '../ui/Message';
import { Section } from '../ui/Page';
import type { ToolDetails } from './WhyChain';

type Action = ToolDetails['actions'][number];
type Answer = FunctionReturnType<typeof api.calls.look>;

export function TryHere({ tool }: { tool: ToolDetails }) {
  const looks = tool.actions.filter(({ enabled, level }) => enabled && level === 'look');
  const [picked, setPicked] = useState<string | null>(null);
  const action =
    looks.find(({ id }) => id === picked) ??
    looks.find(({ fields }) => fields.some(({ example }) => example)) ??
    looks[0];
  if (!action) return null;
  return (
    <Section title="Try it here" note="You look it up yourself, without an AI app. It is recorded like any other use.">
      <div className="grid justify-items-start gap-4 border-y border-line py-4">
        {looks.length > 1 && (
          <Select
            label="What to look up"
            value={String(action.id)}
            options={looks.map(({ id, title }) => ({ value: String(id), label: title }))}
            onChange={setPicked}
          />
        )}
        <Look key={action.id} action={action} />
      </div>
    </Section>
  );
}

function Look({ action }: { action: Action }) {
  const look = useAction(api.calls.look);
  const { run, pending, problem } = useRun();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [filled, setFilled] = useState(() =>
    Object.fromEntries(action.fields.map(({ name, example }) => [name, example])),
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const sent = action.fields.filter(({ name }) => filled[name].trim());
    const input = Object.fromEntries(
      sent.map(({ name, isNumber }) => [name, isNumber ? Number(filled[name]) : filled[name]]),
    );
    setAnswer(null);
    void run(async () => setAnswer(await look({ actionId: action.id, input: JSON.stringify(input) })));
  };
  return (
    <form onSubmit={submit} className="grid w-full max-w-md gap-4">
      {action.fields.map(({ name, label, hint, isNumber, isRequired }) => (
        <TextField
          key={name}
          label={hint || label}
          type={isNumber ? 'number' : 'text'}
          step="any"
          value={filled[name]}
          onValueChange={(value) => setFilled({ ...filled, [name]: value })}
          required={isRequired}
        />
      ))}
      <Button type="submit" pending={pending} className="justify-self-start">
        {action.title}
      </Button>
      <Problem>{problem ?? (answer?.ok === false ? answer.problem : null)}</Problem>
      {answer?.ok && (
        <pre
          role="status"
          tabIndex={0}
          aria-label="Answer"
          className="max-h-80 overflow-auto rounded-lg bg-fill px-3.5 py-2.5 font-sans whitespace-pre-wrap wrap-anywhere"
        >
          {answer.text}
        </pre>
      )}
    </form>
  );
}
