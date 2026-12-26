'use client';

import { useQuery } from 'convex/react';
import type { ReactNode } from 'react';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { clock, firstName } from '@/lib/words';
import { ForAsker } from '../requests/ForAsker';
import { askedTitle } from '../requests/outcomeWords';
import { HAS_QUESTION } from '../requests/waitWords';
import { ButtonLink } from '../ui/Button';
import { PersonMark, ToolMark } from '../ui/marks';
import { Section } from '../ui/Page';

const SHOWN = 3;

type Waiting = {
  key: string;
  mark: ReactNode;
  sentence: string;
  detail: ReactNode;
  wanted?: ReactNode;
  href: string;
  button: string;
};

export function WaitingForYou() {
  const checks = useQuery(api.checks.waiting) ?? [];
  const requests = useQuery(api.requests.inbox)?.yours ?? [];
  const questions = (useQuery(api.requests.mine) ?? []).filter(({ question }) => question !== null);
  const items: Waiting[] = [
    ...checks.map((check) => ({
      key: check.id,
      mark: <ToolMark slug={check.tool.slug} name={check.tool.name} />,
      sentence: `${check.confirmLabel} needs your OK`,
      detail: `${check.agent} wants to do this in ${check.tool.name}. The question runs out at ${clock(check.expiresAt)}.`,
      href: `/checks/${check.id}`,
      button: 'Check it',
    })),
    ...questions.map((request) => ({
      key: request.id,
      mark: <ToolMark slug={request.tool.slug} name={request.tool.name} />,
      sentence: `${HAS_QUESTION} about ${request.tool.name}`,
      detail: `“${request.question}”`,
      href: `/requests/${request.id}`,
      button: 'Answer',
    })),
    ...requests.map((request) => ({
      key: request.id,
      mark: <PersonMark name={request.person} />,
      sentence: askedTitle(request, firstName),
      detail: `“${request.reason}”`,
      wanted: (
        <>
          {request.isForAsker && <ForAsker person={request.person} />}
          {request.wantedTo && (
            <p>
              {request.agent ?? 'The AI app'} wanted to: <span className="font-semibold">{request.wantedTo}</span>
            </p>
          )}
        </>
      ),
      href: `/requests/${request.id}`,
      button: 'Decide',
    })),
  ];
  if (items.length === 0) return null;
  const moreChecks = Math.max(0, checks.length - SHOWN);
  const more = items.length - SHOWN - moreChecks;
  return (
    <Section title="Waiting for you">
      <ul className="grid gap-2.5">
        {items.slice(0, SHOWN).map(({ key, mark, sentence, detail, wanted, href, button }, index) => (
          <li
            key={key}
            className="flex flex-wrap items-center gap-x-3.5 gap-y-3 rounded-xl border border-edge bg-raised p-4 shadow-[0_1px_3px_rgb(0_0_0/0.06)]"
          >
            <span className="self-start">{mark}</span>
            <div className="min-w-0 flex-1 basis-60 wrap-anywhere">
              <p className="text-base font-semibold text-balance">{sentence}</p>
              <p className="mt-0.5 line-clamp-3 text-soft">{detail}</p>
              {wanted}
            </div>
            <ButtonLink
              href={href}
              look={index === 0 ? 'primary' : 'secondary'}
              aria-label={`${button}: ${sentence}`}
              className="max-sm:w-full sm:min-w-24"
            >
              {button}
            </ButtonLink>
          </li>
        ))}
      </ul>
      <div className="mt-1.5 -ml-3 flex flex-wrap empty:hidden">
        {moreChecks > 0 && (
          <ButtonLink href="/checks" look="quiet">
            See {moreChecks} more for your OK
          </ButtonLink>
        )}
        {more > 0 && (
          <ButtonLink href="/requests" look="quiet">
            See {plural(more, 'more request', 'more requests')}
          </ButtonLink>
        )}
      </div>
    </Section>
  );
}
