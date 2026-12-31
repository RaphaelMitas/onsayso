'use client';

import { useMutation } from 'convex/react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { focusTitle } from '@/lib/focusOnMount';
import { useRun } from '@/lib/useRun';
import { firstName } from '@/lib/words';
import { TellMe } from '../devices/TellMe';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { TextArea } from '../ui/Fields';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';
import { Status } from '../ui/Status';
import type { RequestDetails } from './RequestReason';
import { deciderName, HAS_QUESTION, waitWords } from './waitWords';

export function MyRequest({ request, onWithdrawn }: { request: RequestDetails; onWithdrawn: () => void }) {
  const withdraw = useMutation(api.requests.withdraw);
  const { run, pending, problem } = useRun();
  const { company } = useViewer();
  const { question, agent, tool } = request;
  const steps = [
    ...waitWords(request, company.sendsMail),
    agent && `${agent} hears the answer while it waits. Later, this page shows what to tell it.`,
    tool.account === 'personal' && `You will also need your own account in ${tool.name}.`,
  ].filter(Boolean);
  return (
    <div className="grid gap-6">
      {question?.isOpen ? (
        <Answer request={request} question={question} />
      ) : (
        <Section title="What happens next">
          <p className="mb-2 text-base">
            <Status tone="wait">Waiting for {deciderName(request)}</Status>
          </p>
          <ul className="grid max-w-prose list-disc gap-1 pl-4.5 marker:text-soft">
            {steps.map((step) => (
              <li key={step || ''}>{step}</li>
            ))}
          </ul>
        </Section>
      )}
      {!question?.isOpen && <TellMe>{`Get a message when ${deciderName(request)} answers.`}</TellMe>}
      <Problem>{problem}</Problem>
      <Button
        className="justify-self-start"
        pending={pending}
        onClick={() =>
          void run(async () => {
            await withdraw({ requestId: request.id });
            notify('Request withdrawn');
            onWithdrawn();
          })
        }
      >
        Withdraw request
      </Button>
    </div>
  );
}

type AnswerProps = { request: RequestDetails; question: NonNullable<RequestDetails['question']> };

function Answer({ request, question }: AnswerProps) {
  const make = useMutation(api.requests.make);
  const { run, pending, problem } = useRun();
  const [text, setText] = useState('');
  const by = firstName(question.by ?? 'The owner');
  const send = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await make({ toolId: request.tool.id, level: request.level, reason: text });
      notify(`${by} has your answer`);
      focusTitle();
    });
  };
  return (
    <form onSubmit={send} className="grid gap-3">
      <p className="text-base">
        <Status tone="wait">{HAS_QUESTION}</Status>. {by} asks:{' '}
        <span className="font-medium wrap-anywhere">“{question.text}”</span>
      </p>
      <TextArea
        label="Your answer"
        hint={`Your request stays open. ${by} decides after reading this.`}
        value={text}
        onValueChange={setText}
        maxLength={500}
        required
      />
      <Problem>{problem}</Problem>
      <Button type="submit" look="primary" className="justify-self-start" pending={pending} disabled={!text.trim()}>
        Send answer
      </Button>
    </form>
  );
}
