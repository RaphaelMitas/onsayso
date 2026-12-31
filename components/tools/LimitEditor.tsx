'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Limit } from '@/convex/lib/limitRule';
import { amountWords, judgePast, overWords, startLimit, unitWords } from '@/convex/lib/limitRule';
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
type LimitField = Action['limitFields'][number];
type Past = FunctionReturnType<typeof api.pastUses.list>;

const LISTED = 5;
const LEAST_TOP = 100;
const perDayChoices = [1, 2, 3, 5, 10, 20, 50];
const totalChoices = [1, 2, 5, 10, 20, 50];
const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
const amounts = [1, 10, 100, 1000, 10_000, 100_000]
  .flatMap((size) => steps.map((step) => step * size))
  .filter(Number.isInteger);

const inOrder = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);

function stopsFor(uses: Past['uses'], chosen: number) {
  const known = uses.flatMap(({ amount }) => amount ?? []);
  const least = Math.min(chosen, ...known);
  const most = Math.max(chosen, LEAST_TOP, ...known);
  const from = Math.max(
    0,
    amounts.findLastIndex((stop) => stop <= least),
  );
  const to = amounts.findIndex((stop) => stop >= most);
  const range = amounts.slice(from, to === -1 ? undefined : to + 1);
  return inOrder([...range, chosen]);
}

export function LimitEditor({ tool, action }: { tool: ToolDetails; action: Action }) {
  const [name, setName] = useState(action.limit?.field);
  const field = action.limitFields.find((each) => each.name === name) ?? action.limitFields[0];
  const past = useQuery(api.pastUses.list, { actionId: action.id, field: field.name });
  const asksNow = action.check === 'ask' || action.check === 'always';
  return (
    <Section
      title={`A limit for “${action.title}”`}
      note={
        asksNow
          ? 'So far, the person says yes first. With a limit, small ones go ahead without that.'
          : 'Small ones go ahead by themselves. Big ones wait for a yes.'
      }
    >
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
      ) : past === undefined ? (
        <RowsLoading />
      ) : (
        <Chooser key={field.name} tool={tool} action={action} field={field} past={past} />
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

type ChooserProps = { tool: ToolDetails; action: Action; field: LimitField; past: Past };

function Chooser({ tool, action, field, past: { uses, people } }: ChooserProps) {
  const { me } = useViewer();
  const router = useRouter();
  const update = useMutation(api.tools.updateAction);
  const { run, pending, problem } = useRun();
  const now = useNow();
  const [limit, setLimit] = useState(() =>
    action.limit?.field === field.name ? action.limit : startLimit(field, uses),
  );
  const { amount, perDay, total, currency } = limit;
  const [stops] = useState(() => stopsFor(uses, amount));
  const unit = unitWords(field, currency);
  const words = (value: number) => amountWords(value, unit);
  const owner = tool.owner.id === me.id ? 'you' : firstName(tool.owner.name ?? 'the owner');
  const past = judgePast(limit, uses);
  const asked = past.filter(({ over }) => over !== null).reverse();
  const back = `/tools/${tool.slug}?tab=actions`;
  const save = () =>
    void run(async () => {
      await update({ actionId: action.id, check: 'limit', limit });
      notify(`${action.title}: the limit is on`);
      router.push(back);
    });
  return (
    <div className="grid gap-5 border-t border-line pt-5">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-lg leading-8">
        <span>
          Up to <strong className="font-semibold tabular-nums">{words(amount)}</strong> is fine,
        </span>
        <Select
          label="How many a day for each person"
          value={String(perDay)}
          options={inOrder([...perDayChoices, perDay]).map((count) => ({
            value: String(count),
            label: `${count} a day`,
          }))}
          onChange={(count) => setLimit({ ...limit, perDay: Number(count) })}
        />
        <span>for each person and</span>
        <Select
          label="How much a day for everyone together"
          value={String(total)}
          options={inOrder([...totalChoices.map((times) => times * amount), total]).map((sum) => ({
            value: String(sum),
            label: `${words(sum)} a day`,
          }))}
          onChange={(sum) => setLimit({ ...limit, total: Number(sum) })}
        />
        <span>for everyone together. Above that, ask {owner === 'you' ? 'me' : owner}.</span>
      </p>
      {field.currencies && currency && (
        <Select
          label="The currency that counts"
          value={currency}
          options={[...new Set([...field.currencies, currency])].map((code) => ({
            value: code,
            label: `Only ${code}, others ask`,
          }))}
          onChange={(code) => setLimit({ ...limit, currency: code })}
        />
      )}
      <p aria-live="polite" className="text-base">
        {past.length === 0 ? (
          'No AI app has done this yet, so there is nothing to compare the limit with.'
        ) : (
          <>
            Of the last {past.length}, <Dot /> <strong className="font-semibold">{past.length - asked.length}</strong>{' '}
            would have gone ahead and <Dot asks /> <strong className="font-semibold">{asked.length}</strong> would have
            come to {owner}.
          </>
        )}
      </p>
      <Slider
        label={`${field.label} that is fine`}
        stops={stops}
        value={amount}
        read={words}
        tick={(stop) => (/^[125]0*$/.test(String(stop)) ? stop.toLocaleString('en-GB') : null)}
        onChange={(next) => setLimit({ ...limit, amount: next, total: Math.round((total / amount) * next) })}
        above={(stop) => <Dots past={past} from={stops[stops.indexOf(stop) - 1] ?? 0} to={stop} />}
      />
      {asked.length > 0 && (
        <Paged key={`${amount} ${perDay} ${total}`} label="Would have asked" items={asked} size={LISTED}>
          {(shown) => (
            <Rows label="Would have asked">
              {shown.map(({ use, over }, index) => (
                <Row
                  key={index}
                  title={use.amount === null ? 'Not readable' : upperFirst(words(use.amount))}
                  meta={over && (over.type === 'amount' ? 'Above the limit.' : overWords(over, limit, unit))}
                  aside={<span className="text-soft">{whenWords(use.at, now)}</span>}
                />
              ))}
            </Rows>
          )}
        </Paged>
      )}
      <Worst action={action} limit={limit} field={field} people={people} owner={owner} />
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

function Dots({ past, from, to }: { past: ReturnType<typeof judgePast>; from: number; to: number }) {
  return (
    <span className="grid grid-flow-col grid-rows-[repeat(9,auto)] gap-x-0.5 *:mb-0.5">
      {past
        .filter(({ use }) => use.amount !== null && use.amount > from && use.amount <= to)
        .sort((a, b) => Number(b.over !== null) - Number(a.over !== null))
        .map(({ over }, index) => (
          <Dot key={index} asks={over !== null} />
        ))}
    </span>
  );
}

type WorstProps = { action: Action; limit: Limit; field: LimitField; people: number; owner: string };

function Worst({ action, limit, field, people, owner }: WorstProps) {
  const others = action.limitFields.filter(({ name }) => name !== field.name).map(({ label }) => `“${label}”`);
  const each = field.whom.length > 0 ? limit.amount * limit.perDay : limit.amount;
  const most = Math.min(limit.total, each * Math.max(people, 1));
  const who = ['Nobody has access yet', '1 person has access'][people] ?? `${people} people have access`;
  return (
    <p className="max-w-prose text-soft">
      {who}. At worst, if every AI app goes wrong, {amountWords(most, unitWords(field, limit.currency))} go out in 24
      hours before {owner} {owner === 'you' ? 'are' : 'is'} asked.
      {others.length > 0 && ` Only “${field.label}” counts, not ${orWords(others)}.`}
    </p>
  );
}
