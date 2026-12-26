'use client';

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import type { FunctionReturnType } from 'convex/server';
import type { ReactNode } from 'react';
import type { api } from '@/convex/_generated/api';
import { SCRIPTED_AGENT } from '@/convex/lib/scriptedAgent';
import { callTitle, isVisit } from '@/lib/callSentence';
import { useNow } from '@/lib/useNow';
import { clock, dayWords, levelLabel, lowerFirst } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { RowsLoading, Section } from '../ui/Page';
import { Empty, Tag } from '../ui/Rows';
import type { Tone } from '../ui/Status';
import { Status } from '../ui/Status';

export type Call = FunctionReturnType<typeof api.activity.mine>['page'][number] & { person?: string };
type Opening = FunctionReturnType<typeof api.activity.opened>[number];

export const callStates = {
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
  openings?: Opening[];
  who: string;
  status: 'LoadingFirstPage' | 'CanLoadMore' | 'LoadingMore' | 'Exhausted';
  onMore: () => void;
  empty: string;
};

export function Timeline({ calls, openings = [], who, status, onMore, empty }: TimelineProps) {
  if (status === 'LoadingFirstPage') return <RowsLoading />;
  const loadedBackTo = status === 'Exhausted' ? 0 : (calls.at(-1)?.at ?? 0);
  const entries = [
    ...calls.map((call) => ({ id: call.id, at: call.at, view: <CallEntry call={call} who={call.person ?? who} /> })),
    ...openings
      .filter(({ at }) => at >= loadedBackTo)
      .map((opening) => ({ id: opening.id, at: opening.at, view: <OpeningEntry opening={opening} /> })),
  ].sort((a, b) => b.at - a.at);
  if (entries.length === 0) return <Empty>{empty}</Empty>;
  return (
    <div className="grid gap-7">
      <DayList entries={entries} />
      {status !== 'Exhausted' && (
        <Button className="justify-self-start" pending={status === 'LoadingMore'} onClick={onMore}>
          Show earlier
        </Button>
      )}
    </div>
  );
}

type Entry = { id: string; at: number; view: ReactNode };

export function DayList({ entries }: { entries: Entry[] }) {
  const now = useNow();
  const days = Map.groupBy(entries, ({ at }) => dayWords(at, now));
  return (
    <div className="grid gap-7">
      {[...days].map(([day, dayEntries]) => (
        <Section key={day} title={day}>
          <ol className="divide-y divide-line border-y border-line">
            {dayEntries.map(({ id, at, view }) => (
              <li key={id} className="grid grid-cols-[3.25rem_minmax(0,1fr)] py-3">
                <time dateTime={new Date(at).toISOString()} className="text-soft tabular-nums">
                  {clock(at)}
                </time>
                <div className="min-w-0">{view}</div>
              </li>
            ))}
          </ol>
        </Section>
      ))}
    </div>
  );
}

function OpeningEntry({ opening }: { opening: Opening }) {
  const { me } = useViewer();
  const { kind, tool, level, note } = opening;
  const by = opening.by ?? 'Someone';
  if (kind === 'declined') {
    return (
      <>
        <p className="font-medium">
          {by} declined your request for {tool}
        </p>
        {note && <p className="text-soft">“{note}”</p>}
      </>
    );
  }
  const opened = by === me.name ? `You opened ${tool} for yourself` : `${by} opened ${tool} for you`;
  return (
    <p className="font-medium">
      {opened}: {lowerFirst(levelLabel[level])}
    </p>
  );
}

function CallEntry({ call, who }: { call: Call; who: string }) {
  const { company } = useViewer();
  const state = callStates[call.status];
  const inputs = inputRows(call.inputs);
  const isScripted = company.isDemo && call.agent === SCRIPTED_AGENT;
  const place = call.door === 'browser' ? `${call.tool}, in the browser` : call.tool;
  const details = [
    call.person && call.door === 'agent' && `For ${call.person}`,
    call.label && place,
    call.confirmedAt && `${who} confirmed at ${clock(call.confirmedAt)}`,
    accounts[call.account],
    call.problem,
  ].filter(Boolean);
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4">
        <div className="flex min-w-0 flex-1 basis-60 flex-wrap items-center gap-x-2">
          <span className="font-medium">{callTitle(call, who)}</span>
          {!call.agentVerified && !isScripted && <Tag>name not verified</Tag>}
        </div>
        {!isVisit(call) && <Status tone={state.tone}>{state.word}</Status>}
      </div>
      {details.length > 0 && <p className="text-soft">{details.join('. ')}</p>}
      {inputs.length > 0 && (
        <Collapsible className="mt-0.5">
          <CollapsibleTrigger className="inline-flex min-h-7 items-center text-soft underline decoration-edge underline-offset-3 hover:text-ink max-md:min-h-11">
            {({ open }) => (open ? 'Hide what it sent' : 'What it sent')}
          </CollapsibleTrigger>
          <CollapsiblePanel className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 data-ending-style:h-0 data-starting-style:h-0">
            <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 rounded-lg bg-fill px-3 py-2">
              {inputs.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-soft">{label}</dt>
                  <dd className="wrap-anywhere whitespace-pre-wrap">{value}</dd>
                </div>
              ))}
            </dl>
          </CollapsiblePanel>
        </Collapsible>
      )}
    </>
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
