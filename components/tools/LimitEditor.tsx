'use client';

import { useMutation, useQuery } from 'convex/react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Limit, Use } from '@/convex/lib/limitRule';
import { amountWords, overLimit, overWords } from '@/convex/lib/limitRule';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { firstName, orWords, upperFirst, whenWords } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Button, ButtonLink } from '../ui/Button';
import { Select } from '../ui/Fields';
import { Paged } from '../ui/LongList';
import { Offer, Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { RowsLoading, Section } from '../ui/Page';
import { Row, Rows } from '../ui/Rows';
import { Slider } from '../ui/Slider';
import type { ToolDetails } from './WhyChain';

type Action = ToolDetails['actions'][number];
type PastUse = Use<number>;
type LimitField = Action['limitFields'][number];

const SHOWN_USES = 50;
const LISTED = 5;
const START = { amount: 50, perDay: 5 };
const LEAST_TOP = 100;
const perDayChoices = [1, 2, 3, 5, 10, 20, 50];
const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
const amounts = [1, 10, 100, 1000, 10_000, 100_000]
  .flatMap((size) => steps.map((step) => step * size))
  .filter(Number.isInteger);

function stopsFor(uses: PastUse[], chosen: number) {
  const known = uses.flatMap(({ amount }) => amount ?? []);
  const least = Math.min(chosen, ...known);
  const most = Math.max(chosen, LEAST_TOP, ...known);
  const from = Math.max(
    0,
    amounts.findLastIndex((stop) => stop <= least),
  );
  const to = amounts.findIndex((stop) => stop >= most);
  const range = amounts.slice(from, to === -1 ? undefined : to + 1);
  return [...new Set([...range, chosen])].sort((a, b) => a - b);
}

const judged = (limit: Limit, uses: PastUse[]) =>
  uses.map((use, index) => ({ index, use, over: overLimit(limit, use, uses.slice(0, index)) })).slice(-SHOWN_USES);

export function LimitEditor({ tool, action }: { tool: ToolDetails; action: Action }) {
  const [name, setName] = useState(action.limit?.field ?? action.limitFields[0].name);
  const field = action.limitFields.find((each) => each.name === name) ?? action.limitFields[0];
  const uses = useQuery(api.pastUses.list, { actionId: action.id, field: field.name });
  return (
    <Section title={`A limit for “${action.title}”`} note="Small ones go ahead by themselves. Big ones wait for a yes.">
      {action.limitFields.length > 1 && (
        <Select
          label="What the limit counts"
          value={field.name}
          options={action.limitFields.map((each) => ({ value: each.name, label: each.label }))}
          onChange={setName}
        />
      )}
      {!tool.logInputs ? (
        <NeedsRecord tool={tool} />
      ) : uses === undefined ? (
        <RowsLoading />
      ) : (
        <Chooser key={field.name} tool={tool} action={action} field={field} uses={uses} />
      )}
    </Section>
  );
}

function NeedsRecord({ tool }: { tool: ToolDetails }) {
  return (
    <Offer action={<ButtonLink href={`/tools/${tool.slug}?tab=settings`}>Go to settings</ButtonLink>}>
      A limit adds up what AI apps sent. For that, switch on “Record what AI apps send” first.
    </Offer>
  );
}

type ChooserProps = { tool: ToolDetails; action: Action; field: LimitField; uses: PastUse[] };

function Chooser({ tool, action, field, uses }: ChooserProps) {
  const { me } = useViewer();
  const router = useRouter();
  const update = useMutation(api.tools.updateAction);
  const { run, pending, problem } = useRun();
  const now = useNow();
  const [{ amount, perDay }, setChosen] = useState(action.limit ?? START);
  const [stops] = useState(() => stopsFor(uses, amount));
  const limit = { field: field.name, amount, perDay };
  const words = (value: number) => amountWords(value, field.unit);
  const owner = tool.owner.id === me.id ? 'you' : firstName(tool.owner.name ?? 'the owner');
  const past = judged(limit, uses);
  const asked = past.filter(({ over }) => over !== null).reverse();
  const back = `/tools/${tool.slug}?tab=actions`;
  const save = () =>
    void run(async () => {
      await update({ actionId: action.id, check: 'limit', limit });
      notify(`${action.title}: the limit is on`);
      router.push(back);
    });
  return (
    <div className="grid gap-6 border-t border-line pt-5">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-lg leading-8">
        <span>
          Up to <strong className="font-semibold tabular-nums">{words(amount)}</strong> is fine,
        </span>
        <Select
          label="How many a day for each person"
          value={String(perDay)}
          options={[...new Set([...perDayChoices, perDay])]
            .sort((a, b) => a - b)
            .map((count) => ({ value: String(count), label: `${count} a day` }))}
          onChange={(count) => setChosen({ amount, perDay: Number(count) })}
        />
        <span>for each person. Above that, ask {owner === 'you' ? 'me' : owner}.</span>
      </p>
      <Slider
        label={`${field.label} that is fine`}
        stops={stops}
        value={amount}
        read={words}
        tick={(value) => value.toLocaleString('en-GB')}
        onChange={(next) => setChosen({ amount: next, perDay })}
        above={(stop) => <Dots past={past} from={stops[stops.indexOf(stop) - 1] ?? 0} to={stop} />}
      />
      {past.length === 0 ? (
        <p className="text-soft">No AI app has done this yet, so there is nothing to compare the limit with.</p>
      ) : (
        <div className="grid gap-3">
          <p aria-live="polite" className="text-base">
            With this limit, <Dot /> <strong className="font-semibold">{past.length - asked.length}</strong> of the last{' '}
            {past.length} would have gone ahead and <Dot asks />{' '}
            <strong className="font-semibold">{asked.length}</strong> would have come to {owner}.
          </p>
          {asked.length > 0 && (
            <Paged key={`${amount} ${perDay}`} label="Would have asked" items={asked} size={LISTED}>
              {(shown) => (
                <Rows label="Would have asked">
                  {shown.map(({ index, use, over }) => (
                    <Row
                      key={index}
                      title={use.amount === null ? 'Not readable' : upperFirst(words(use.amount))}
                      meta={over && (over.type === 'amount' ? 'Above the limit.' : overWords(over, limit, field.unit))}
                      aside={<span className="text-soft">{whenWords(use.at, now)}</span>}
                    />
                  ))}
                </Rows>
              )}
            </Paged>
          )}
        </div>
      )}
      <Safety action={action} limit={limit} field={field} owner={owner} />
      <Problem>{problem}</Problem>
      <div className="flex flex-wrap gap-2">
        <Button look="primary" pending={pending} onClick={save}>
          Use this limit
        </Button>
        <ButtonLink href={back}>Cancel</ButtonLink>
      </div>
    </div>
  );
}

function Dot({ asks = false }: { asks?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-2 rounded-full transition-colors ${asks ? 'border-2 border-wait' : 'bg-accent'}`}
    />
  );
}

function Dots({ past, from, to }: { past: ReturnType<typeof judged>; from: number; to: number }) {
  const here = past.filter(({ use }) => use.amount !== null && use.amount > from && use.amount <= to);
  return (
    <span className="grid grid-flow-col grid-rows-[repeat(9,auto)] gap-x-0.5 *:mb-0.5">
      {here
        .sort((a, b) => Number(b.over !== null) - Number(a.over !== null))
        .map(({ index, over }) => (
          <Dot key={index} asks={over !== null} />
        ))}
    </span>
  );
}

type SafetyProps = { action: Action; limit: Limit; field: LimitField; owner: string };

function Safety({ action, limit, field, owner }: SafetyProps) {
  const { whom } = field;
  const others = action.limitFields.filter(({ name }) => name !== field.name).map(({ label }) => `“${label}”`);
  const most = whom.length > 0 ? limit.amount * limit.perDay : limit.amount;
  return (
    <ul aria-label="Good to know" className="grid max-w-prose list-disc gap-1 pl-4.5 text-soft marker:text-soft">
      <li>
        {whom.length > 0
          ? `Splitting does not help: everything for the same ${orWords(whom)} is added up.`
          : 'This action does not say who it is for, so everything one person sends in 24 hours is added up.'}
      </li>
      <li>
        At worst, an AI app that goes wrong reaches {amountWords(most, field.unit)} a day for one person. Then it has to
        ask {owner}.
      </li>
      {others.length > 0 && (
        <li>
          Only “{field.label}” counts, not {orWords(others)}.
        </li>
      )}
      <li>An amount that can’t be read for sure always goes to {owner}.</li>
    </ul>
  );
}
