'use client';

import { useMutation } from 'convex/react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { firstName, joinWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { TextArea } from '../ui/Fields';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';
import { Status } from '../ui/Status';
import type { RequestDetails } from './RequestReason';

export function MyRequest({ request }: { request: RequestDetails }) {
  const withdraw = useMutation(api.requests.withdraw);
  const { run, pending, problem } = useRun();
  const { question, decider, agent, tool, admins } = request;
  const admin = admins.length > 0 ? joinWords(admins.slice(0, 2).map(firstName)) : 'an admin';
  const decides = decider ? firstName(decider.name) : admin;
  const steps = [
    decider?.standsInFor
      ? `${decides} decides, because ${firstName(decider.standsInFor)} is away.`
      : `${decider ? decides : `An admin decides: ${admin}`}${decider ? ' decides.' : '.'}`,
    request.sendsMail
      ? 'You get an email with the answer. You also see it on every page here.'
      : 'You see the answer on every page here as soon as it is there.',
    decider &&
      admins.some((each) => each !== decider.name) &&
      (request.escalated
        ? `${admin} can decide too, because this has waited for more than a working day.`
        : `If there is no answer after one working day, ${admin} can decide too.`),
    agent && `${agent} hears the answer while it waits. Later, this page shows what to tell it.`,
    tool.account === 'personal' && `You will also need your own account in ${tool.name}.`,
  ].filter(Boolean);
  return (
    <div className="grid gap-6">
      {question?.isOpen ? (
        <Answer request={request} question={question} />
      ) : (
        <Section title="What happens next">
          <p className="mb-2 text-base" role="status">
            <Status tone="wait">Waiting for {decides}</Status>
          </p>
          <ul className="grid max-w-prose list-disc gap-1 pl-4.5 marker:text-soft">
            {steps.map((step) => (
              <li key={step || ''}>{step}</li>
            ))}
          </ul>
        </Section>
      )}
      <Problem>{problem}</Problem>
      <Button
        className="justify-self-start"
        pending={pending}
        onClick={() => void run(async () => void (await withdraw({ requestId: request.id })))}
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
    });
  };
  return (
    <form onSubmit={send} className="grid gap-3">
      <p className="text-base">
        <Status tone="wait">{by} asks</Status>: <span className="font-medium wrap-anywhere">“{question.text}”</span>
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
