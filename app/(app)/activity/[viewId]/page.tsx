'use client';

import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { useParams } from 'next/navigation';
import { AskFirst } from '@/components/activity/AskFirst';
import { Timeline } from '@/components/activity/Timeline';
import { useViewer } from '@/components/shell/viewer';
import { ButtonLink } from '@/components/ui/Button';
import { PersonMark } from '@/components/ui/marks';
import { Hint } from '@/components/ui/Message';
import { Missing, Page, PageLoading } from '@/components/ui/Page';
import { api } from '@/convex/_generated/api';
import { firstName } from '@/lib/words';

const PAGE = 30;

export default function RecordPage() {
  const { viewId } = useParams<{ viewId: string }>();
  const { me } = useViewer();
  const view = useQuery(api.activity.view, me.isAdmin ? { viewId } : 'skip');
  const isOpen = view?.state.is === 'open';
  const openAgreed = useMutation(api.activity.openAgreed);
  const { results, status, loadMore } = usePaginatedQuery(api.activity.record, isOpen ? { viewId } : 'skip', {
    initialNumItems: PAGE,
  });

  if (view === undefined && me.isAdmin) return <PageLoading title="Record" />;
  if (!view) {
    return (
      <Missing title="This record is closed">
        A record closes 30 minutes after an admin opens it. To see it again, open it from Access with a reason.
      </Missing>
    );
  }
  const name = firstName(view.person.name);
  return (
    <Page
      back={{ href: `/access?who=${view.person.id}`, label: `${name} in Access` }}
      mark={<PersonMark name={view.person.name} size="large" />}
      title={`Record of ${view.person.name}`}
      intro={[view.person.team, view.person.email].filter(Boolean).join(', ')}
      actions={<ButtonLink href="/what-we-store">What we store</ButtonLink>}
    >
      <Hint>
        <p>
          Your reason: <span className="font-medium">“{view.reason}”</span>
        </p>
        <p className="text-soft">
          {name} can see it, together with your name{isOpen ? '' : ', once you open the record'}.
        </p>
      </Hint>
      {isOpen ? (
        <Timeline
          calls={results}
          who={name}
          status={status}
          onMore={() => loadMore(PAGE)}
          empty={`${name} has not used a tool yet.`}
        />
      ) : (
        <AskFirst state={view.state} onOpen={() => openAgreed({ viewId: view.id })} />
      )}
    </Page>
  );
}
