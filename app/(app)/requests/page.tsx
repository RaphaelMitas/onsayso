'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { DecidedRow, MyRequestRow } from '@/components/requests/OutcomeRow';
import { RequestRow } from '@/components/requests/RequestRow';
import { StandIn } from '@/components/requests/StandIn';
import { WaitingList } from '@/components/requests/WaitingList';
import { useViewer } from '@/components/shell/viewer';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { Pager } from '@/components/ui/Pager';
import { Empty, Rows } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';

const PER_PAGE = 10;

export default function RequestsPage() {
  const { me } = useViewer();
  const inbox = useQuery(api.requests.inbox);
  const mine = useQuery(api.requests.mine);
  const standsIn = useQuery(api.standIns.mine);
  if (!inbox || !mine || !standsIn) return <PageLoading title="Requests" />;
  const decides = me.isAdmin || me.ownsTools || standsIn.youDecideFor.length > 0;
  const overdue = inbox.others.filter((request) => request.escalated);
  const others = inbox.others.filter((request) => !request.escalated);
  const yours = [...inbox.yours, ...overdue];
  return (
    <Page
      title="Requests"
      intro={
        decides ? 'People who want to use a tool, and why. You decide.' : 'What you asked for, and what came back.'
      }
    >
      {decides && (
        <Section title="For you">
          {yours.length > 0 ? <WaitingList requests={yours} me={me.name} /> : <Empty>Nobody is waiting for you.</Empty>}
        </Section>
      )}
      {inbox.asked.length > 0 && (
        <Section title="Waiting for an answer" note="Someone asked back. You can still decide.">
          <Rows>
            {inbox.asked.map((request) => (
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
      {(mine.length > 0 || !decides) && (
        <Section title="You asked for">
          {mine.length > 0 ? (
            <Rows>
              {mine.map((request) => (
                <MyRequestRow key={request.id} request={request} />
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
