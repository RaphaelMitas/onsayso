'use client';

import { useQuery } from 'convex/react';
import { RequestRow } from '@/components/requests/RequestRow';
import { useViewer } from '@/components/shell/viewer';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { Empty, Rows } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';

export default function RequestsPage() {
  const { me } = useViewer();
  const inbox = useQuery(api.requests.inbox);
  if (!inbox) return <PageLoading title="Requests" />;
  const overdue = inbox.others.filter((request) => request.escalated);
  const others = inbox.others.filter((request) => !request.escalated);
  return (
    <Page title="Requests" intro="People who want to use a tool, and why. You decide.">
      <Section title="For you">
        {inbox.yours.length + overdue.length > 0 ? (
          <Rows>
            {inbox.yours.map((request) => (
              <RequestRow key={request.id} request={request} />
            ))}
            {overdue.map((request) => (
              <RequestRow key={request.id} request={request} showOwner />
            ))}
          </Rows>
        ) : (
          <Empty>Nobody is waiting for you.</Empty>
        )}
      </Section>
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
    </Page>
  );
}
