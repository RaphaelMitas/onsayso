'use client';

import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { callSentence, isVisit } from '@/lib/callSentence';
import { useNow } from '@/lib/useNow';
import { clock, dayWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { RowsLoading, Section } from '../ui/Page';
import { Empty, Tag } from '../ui/Rows';
import type { Tone } from '../ui/Status';
import { Status } from '../ui/Status';

export type Call = FunctionReturnType<typeof api.activity.mine>['page'][number];

const states = {
  waiting: { tone: 'wait', word: 'Waits for a yes' },
  running: { tone: 'wait', word: 'Running' },
  done: { tone: 'ok', word: 'Done' },
  failed: { tone: 'no', word: 'Did not work' },
  stopped: { tone: 'off', word: 'Stopped' },
  refused: { tone: 'no', word: 'Not allowed' },
  expired: { tone: 'off', word: 'Ran out' },
  unknown: { tone: 'wait', word: 'Not clear if it worked' },
} satisfies Record<Call['status'], { tone: Tone; word: string }>;

const accounts = {
  personal: 'With the personal account',
  shared: 'With the shared account',
  none: null,
} satisfies Record<Call['account'], string | null>;

type TimelineProps = {
  calls: Call[];
  who: string;
  status: 'LoadingFirstPage' | 'CanLoadMore' | 'LoadingMore' | 'Exhausted';
  onMore: () => void;
  empty: string;
};

export function Timeline({ calls, who, status, onMore, empty }: TimelineProps) {
  const now = useNow();
  if (status === 'LoadingFirstPage') return <RowsLoading />;
  if (calls.length === 0) return <Empty>{empty}</Empty>;
  const days = Map.groupBy(calls, (call) => dayWords(call.at, now));
  return (
    <div className="grid gap-7">
      {[...days].map(([day, entries]) => (
        <Section key={day} title={day}>
          <ol className="divide-y divide-line border-y border-line">
            {entries.map((call) => (
              <Entry key={call.id} call={call} who={who} />
            ))}
          </ol>
        </Section>
      ))}
      {status !== 'Exhausted' && (
        <Button className="justify-self-start" pending={status === 'LoadingMore'} onClick={onMore}>
          Show earlier
        </Button>
      )}
    </div>
  );
}

function Entry({ call, who }: { call: Call; who: string }) {
  const state = states[call.status];
  const inputs = inputRows(call.inputs);
  const details = [accounts[call.account], call.problem].filter(Boolean);
  return (
    <li className="grid grid-cols-[3.25rem_minmax(0,1fr)] py-3">
      <time dateTime={new Date(call.at).toISOString()} className="text-soft tabular-nums">
        {clock(call.at)}
      </time>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-4">
          <div className="flex min-w-0 flex-1 basis-60 flex-wrap items-center gap-x-2">
            <span className="font-medium">{callSentence(call, who)}</span>
            {!call.agentVerified && <Tag>name not verified</Tag>}
          </div>
          {!isVisit(call) && <Status tone={state.tone}>{state.word}</Status>}
        </div>
        {details.length > 0 && <p className="text-soft">{details.join('. ')}</p>}
        {inputs.length > 0 && (
          <details className="group mt-0.5">
            <summary className="inline-flex min-h-7 items-center text-soft underline decoration-edge underline-offset-3 hover:text-ink max-md:min-h-11">
              <span className="group-open:hidden">What it sent</span>
              <span className="hidden group-open:inline">Hide what it sent</span>
            </summary>
            <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 rounded-lg bg-fill px-3 py-2">
              {inputs.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-soft">{label}</dt>
                  <dd className="wrap-anywhere whitespace-pre-wrap">{value}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </div>
    </li>
  );
}

function inputRows(inputs: string | null): [string, string][] {
  if (!inputs) return [];
  try {
    const parsed: unknown = JSON.parse(inputs);
    if (typeof parsed !== 'object' || parsed === null) return [['Sent', inputs]];
    return Object.entries(parsed).map(([key, value]) => [
      key.replaceAll('_', ' '),
      typeof value === 'string' ? value : JSON.stringify(value),
    ]);
  } catch {
    return [['Sent', inputs]];
  }
}
