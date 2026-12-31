'use client';

import { useQuery } from 'convex/react';
import Link from 'next/link';
import { useState } from 'react';
import { TellMe } from '@/components/devices/TellMe';
import { DecidedRow, MyRequestRow, MyWishRow } from '@/components/requests/OutcomeRow';
import { RequestRow } from '@/components/requests/RequestRow';
import { StandIn } from '@/components/requests/StandIn';
import { listWords } from '@/components/requests/waitWords';
import { WaitingList } from '@/components/requests/WaitingList';
import { useViewer } from '@/components/shell/viewer';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { Pager } from '@/components/ui/Pager';
import { Empty, Row, Rows } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { useNow } from '@/lib/useNow';
import { DAY } from '@/lib/words';

const PER_PAGE = 10;

export default function RequestsPage() {
  const { me, company } = useViewer();
  const inbox = useQuery(api.requests.inbox);
  const mine = useQuery(api.requests.mine);
  const standsIn = useQuery(api.standIns.mine);
  const wishes = useQuery(api.wishes.list);
  const wentAhead = useQuery(api.pastUses.wentAhead) ?? [];
  const now = useNow();
  if (!inbox || !mine || !standsIn || !wishes) return <PageLoading title="Requests" />;
  const decides = me.isAdmin || me.ownsTools || standsIn.youDecideFor.length > 0;
  const { yours, others, asked } = inbox;
  const recent = wishes.answered.filter(({ askedAt }) => now - askedAt < 30 * DAY);
  const myWishes = [...wishes.waiting, ...recent].filter(({ isMine }) => isMine);
  const waiting = mine.filter(({ status, question }) => status === 'waiting' && !question);
  const isWaiting = waiting.length > 0 || myWishes.some(({ status }) => status === 'waiting');
  const hasAsked = mine.length + myWishes.length > 0;
  return (
    <Page
      title="Requests"
      intro={
        decides ? 'People who want to use a tool, and why. You decide.' : 'What you asked for, and what came back.'
      }
    >
      {decides && (
        <Section
          title="For you"
          note={wentAhead.map(({ actionId, slug, title, count, sum }) => (
            <span key={actionId} className="block">
              <Link href={`/tools/${slug}?tab=actions`} className="underline underline-offset-3">
                {title}
              </Link>
              {`: ${count} went ahead without a yes in the last 24 hours, ${sum ? `together ${sum}` : 'the sum can’t be read for sure'}.`}
            </span>
          ))}
        >
          {yours.length > 0 ? <WaitingList requests={yours} me={me.name} /> : <Empty>Nobody is waiting for you.</Empty>}
        </Section>
      )}
      <TellMe>
        {decides ? 'Get a message when someone needs your decision.' : 'Get a message when there is an answer.'}
      </TellMe>
      {me.isAdmin && wishes.waiting.length > 0 && (
        <Section title="Wishes for new tools">
          <Rows>
            <Row href="/wishes" title={`${plural(wishes.waiting.length, 'wish waits', 'wishes wait')} for an answer`} />
          </Rows>
        </Section>
      )}
      {asked.length > 0 && (
        <Section title="Waiting for an answer" note="Someone asked back. You can still decide.">
          <Rows>
            {asked.map((request) => (
              <RequestRow key={request.id} request={request} />
            ))}
          </Rows>
        </Section>
      )}
      {me.isAdmin && others.length > 0 && (
        <Section
          title="Waiting for other owners"
          note="You can decide these too. After a working day without an answer they move to your list."
        >
          <Rows>
            {others.map((request) => (
              <RequestRow key={request.id} request={request} showOwner />
            ))}
          </Rows>
        </Section>
      )}
      {(hasAsked || !decides) && (
        <Section title="You asked for" note={isWaiting && listWords(waiting, company.sendsMail)}>
          {hasAsked ? (
            <Rows>
              {mine.map((request) => (
                <MyRequestRow key={request.id} request={request} />
              ))}
              {myWishes.map((wish) => (
                <MyWishRow key={wish.id} wish={wish} admins={wishes.answeredBy} />
              ))}
            </Rows>
          ) : (
            <Empty>You have not asked for a tool in the last 30 days.</Empty>
          )}
        </Section>
      )}
      {decides && <Decided />}
      <StandIn />
    </Page>
  );
}

function Decided() {
  const decided = useQuery(api.requests.decided) ?? [];
  const [page, setPage] = useState(1);
  if (decided.length === 0) return null;
  return (
    <Section title="Decided" note="The last 30 days.">
      <div className="grid gap-4">
        <Rows>
          {decided.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((request) => (
            <DecidedRow key={request.id} request={request} />
          ))}
        </Rows>
        <Pager label="Decided requests" page={page} pages={Math.ceil(decided.length / PER_PAGE)} onChange={setPage} />
      </div>
    </Section>
  );
}
