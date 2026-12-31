'use client';

import { useQuery } from 'convex/react';
import Link from 'next/link';
import type { FunctionReturnType } from 'convex/server';
import { checkWords } from '@/components/report/rules';
import { Missing, Page, PageLoading } from '@/components/ui/Page';
import { PrintButton } from '@/components/ui/PrintButton';
import { Empty } from '@/components/ui/Rows';
import { reachedWords } from '@/components/usage/words';
import { api } from '@/convex/_generated/api';
import { peopleWords, plural } from '@/convex/lib/describe';
import { joinWords } from '@/lib/words';

const title = 'What AI apps can change here';

type Tool = NonNullable<FunctionReturnType<typeof api.report.whatCanChange>>['tools'][number];

function whoWords({ people, byName, groups }: Tool) {
  if (people === 0) return 'Nobody right now';
  const everyone = groups.find(({ id }) => id === null);
  if (everyone) return `Everyone, ${peopleWords(people)}`;
  if (groups.length === 0) return `${peopleWords(people)} by name`;
  const through = [
    ...groups.map(({ name, size }) => `${name} (${size})`),
    ...(byName > 0 ? [`${peopleWords(byName)} by name`] : []),
  ];
  return `${peopleWords(people)}: ${joinWords(through)}`;
}

export default function WhatCanChangePage() {
  const list = useQuery(api.report.whatCanChange);
  if (list === undefined) return <PageLoading title={title} />;
  if (!list) return <Missing title="You can’t open this page">Ask an admin to print it for you.</Missing>;
  const actions = list.tools.reduce((sum, tool) => sum + tool.actions.length, 0);
  return (
    <Page
      title={title}
      intro={
        <>
          Every action that changes something in{' '}
          {list.isEverything ? `the open tools of ${list.companyName}` : 'your tools'}, who may do it, and whether the
          person has to say yes first. {plural(actions, 'action', 'actions')} in{' '}
          {plural(list.tools.length, 'tool', 'tools')}. An AI app can never do more than its person.
        </>
      }
      actions={<PrintButton />}
    >
      {list.tools.length === 0 ? (
        <Empty>No open tool has an action that changes something.</Empty>
      ) : (
        <ul className="grid gap-7 print:gap-4">
          {list.tools.map((tool) => (
            <li key={tool.slug} className="break-inside-avoid">
              <h2 className="text-[15px] font-semibold">
                <Link href={`/tools/${tool.slug}?tab=actions`} className="hover:underline">
                  {tool.name}
                </Link>
              </h2>
              <p className="mb-2 text-soft">Who may change things: {whoWords(tool)}</p>
              <dl className="divide-y divide-line border-y border-line">
                {tool.actions.map(({ id, title: name, check, limitWords, switchedOff }) => (
                  <div key={id} className="grid gap-x-6 py-2.5 sm:grid-cols-2 print:grid-cols-2 print:py-1.5">
                    <dt className="font-medium">{name}</dt>
                    <dd>
                      {limitWords ? `Goes ahead ${limitWords}` : checkWords[check].title}
                      <div className="text-soft">
                        {checkWords[check].detail}
                        {check === 'ask' &&
                          (switchedOff
                            ? ` ${reachedWords(switchedOff)} did.`
                            : ` Fewer than ${list.minPeople} people did, or nobody.`)}
                      </div>
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
