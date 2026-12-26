'use client';

import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { useNow } from '@/lib/useNow';
import { momentWords } from '@/lib/words';
import { Status } from '../ui/Status';

export type RequestDetails = NonNullable<FunctionReturnType<typeof api.requests.get>>;

export function RequestReason({ request }: { request: RequestDetails }) {
  const now = useNow();
  const [latest, ...earlier] = request.reasons;
  const { attempt, question } = request;
  const facts = attempt?.facts.filter(({ value }) => !attempt.label.includes(value)) ?? [];
  const written = (agent: string | null) => `Written by ${agent ?? (request.isMine ? 'you' : request.person.name)}`;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <figure>
        <blockquote className="border-l-2 border-ink pl-4 text-lg leading-7 whitespace-pre-wrap wrap-anywhere">
          “{latest.reason}”
        </blockquote>
        <figcaption className="mt-1 pl-4.5 text-soft wrap-anywhere">
          {written(latest.agent)} {momentWords(latest.at, now)}
          {question && !question.isOpen && `. ${question.by} had asked: “${question.text}”`}
        </figcaption>
      </figure>
      {earlier.length > 0 && (
        <div className="pl-4.5">
          <p className="text-soft">Before that:</p>
          <ul className="grid gap-1">
            {earlier.map(({ reason, agent, at }) => (
              <li key={at} className="whitespace-pre-wrap wrap-anywhere">
                “{reason}”{' '}
                <span className="text-soft">
                  {written(agent)} {momentWords(at, now)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {attempt && (
        <div className="min-w-0 rounded-lg bg-fill px-3.5 py-2.5 wrap-anywhere">
          <p>
            {request.agent ?? 'The AI app'} wanted to: <span className="font-semibold">{attempt.label}</span>
          </p>
          {attempt.before && (
            <p>
              <Status tone="wait">{attempt.before === attempt.label ? 'The details changed' : 'This changed'}</Status>
              {attempt.before === attempt.label ? ' since the first time.' : `. Before: ${attempt.before}`}
            </p>
          )}
          {facts.length > 0 && (
            <dl className="flex flex-wrap gap-x-4 text-soft">
              {facts.map(({ label, value }) => (
                <div key={label} className="min-w-0">
                  <dt className="inline">{label}: </dt>
                  <dd className="inline whitespace-pre-wrap text-ink wrap-anywhere">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </div>
  );
}
