'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { peopleWords } from '@/convex/lib/describe';
import { amountWords, judgePast, overWords, perDayChoices, startLimit } from '@/convex/lib/limitRule';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { firstName, upperFirst, whenWords } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Button, ButtonLink } from '../ui/Button';
import { Select } from '../ui/Fields';
import { Paged } from '../ui/LongList';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { RowsLoading, Section } from '../ui/Page';
import { Row, Rows } from '../ui/Rows';
import { Slider } from '../ui/Slider';
import type { ToolDetails } from './WhyChain';

type Action = ToolDetails['actions'][number];
type Past = FunctionReturnType<typeof api.pastUses.list>;

const totalChoices = [1, 2, 5, 10, 20, 50];
const steps = [10, 15, 20, 25, 30, 40, 50, 60, 80];
const amounts = [1, 2, 5, ...[1, 10, 100, 1000, 10_000].flatMap((size) => steps.map((step) => step * size))];

const inOrder = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);

function stopsFor(uses: Past['uses'], chosen: number) {
  const known = [5, 100, chosen, ...uses.flatMap(({ amount }) => amount ?? [])];
  const from = amounts.findLast((stop) => stop <= Math.min(...known)) ?? 0;
  const to = amounts.find((stop) => stop >= Math.max(...known)) ?? Infinity;
  return inOrder([...amounts.filter((stop) => stop >= from && stop <= to), chosen]);
}

export function LimitEditor({ tool, action }: { tool: ToolDetails; action: Action }) {
  const [name, setName] = useState(action.limit?.field);
  const field = action.limitFields.find((each) => each.name === name) ?? action.limitFields[0];
  const isForPeople = action.check === 'people';
  const past = useQuery(api.pastUses.list, { actionId: action.id, field: field.name });
  return (
    <Section title={`A limit for “${action.title}”`} note={isForPeople && 'So far, AI apps can’t do this at all.'}>
      {action.limitFields.length > 1 && (
        <Select
          label="What the limit counts"
          value={field.name}
          options={action.limitFields.map((each) => ({ value: each.name, label: each.label }))}
          onChange={setName}
        />
      )}
      {past === undefined ? (
        <RowsLoading />
      ) : (
        <Chooser key={field.name} tool={tool} action={action} field={field} past={past} />
      )}
    </Section>
  );
}

type ChooserProps = { tool: ToolDetails; action: Action; field: Action['limitFields'][number]; past: Past };

function Chooser({ tool, action, field, past: { uses, people, isTooMany } }: ChooserProps) {
  const { me } = useViewer();
  const router = useRouter();
  const update = useMutation(api.tools.updateAction);
  const { run, pending, problem } = useRun();
  const now = useNow();
  const [limit, setLimit] = useState(() =>
    action.limit?.field === field.name ? action.limit : startLimit(field.name),
  );
  const { amount, perDay, total } = limit;
  const [stops] = useState(() => stopsFor(uses, amount));
  const words = (value: number) => amountWords(value, field.unit);
  const owner = tool.owner.id === me.id ? 'you' : firstName(tool.owner.name ?? 'the owner');
  const past = judgePast(limit, uses);
  const asked = past.filter(({ over }) => over !== null).reverse();
  const each = field.whom.length > 0 ? amount * perDay : amount;
  const most = Math.min(total, each * Math.max(people, 1));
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
          options={perDayChoices.map((count) => ({ value: String(count), label: `${count} a day` }))}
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
      <p aria-live="polite" className="text-base">
        {isTooMany ? (
          'This happened too often in 24 hours to compare it with a limit. On such a day, all of them ask.'
        ) : past.length === 0 ? (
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
        onChange={(next) => setLimit({ ...limit, amount: next, total: Math.round((total / amount) * next) })}
        above={(stop) => <Dots past={past} from={stops[stops.indexOf(stop) - 1] ?? 0} to={stop} />}
      />
      {asked.length > 0 && (
        <Paged key={`${amount} ${perDay} ${total}`} label="Would have asked" items={asked} size={5}>
          {(shown) => (
            <Rows label="Would have asked">
              {shown.map(({ use, over }, index) => (
                <Row
                  key={index}
                  title={use.amount === null ? 'Not readable' : upperFirst(words(use.amount))}
                  meta={over && overWords(over, limit, field.unit)}
                  aside={<span className="text-soft">{whenWords(use.at, now)}</span>}
                />
              ))}
            </Rows>
          )}
        </Paged>
      )}
      <p className="max-w-prose text-soft">
        {peopleWords(people)} can use this. At worst, if every AI app goes wrong, {words(most)} go out in 24 hours
        without asking {owner}.
      </p>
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
