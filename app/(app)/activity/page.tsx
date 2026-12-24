'use client';

import { usePaginatedQuery, useQuery } from 'convex/react';
import { Timeline } from '@/components/activity/Timeline';
import { ButtonLink } from '@/components/ui/Button';
import { PersonMark } from '@/components/ui/marks';
import { Page, Section } from '@/components/ui/Page';
import { Empty, Row, Rows } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';
import { useNow } from '@/lib/useNow';
import { momentWords } from '@/lib/words';

const PAGE = 30;

export default function ActivityPage() {
  const { results, status, loadMore } = usePaginatedQuery(api.activity.mine, {}, { initialNumItems: PAGE });
  const openings = useQuery(api.activity.opened);
  const views = useQuery(api.activity.viewsOfMe);
  const now = useNow();
  return (
    <Page
      title="My activity"
      intro="What you and your agents did, and how your requests were answered. Only you see what you did, unless an admin opens it with a reason."
      actions={<ButtonLink href="/what-we-store">What we store</ButtonLink>}
    >
      <Timeline
        calls={results}
        openings={openings}
        who="You"
        status={status}
        onMore={() => loadMore(PAGE)}
        empty="Nothing yet. Once you open a tool or your agent uses one, it shows up here."
      />
      <Section title="Who opened your record">
        {views && views.length > 0 ? (
          <Rows>
            {views.map((view) => (
              <Row
                key={view.id}
                mark={<PersonMark name={view.viewer ?? '?'} />}
                title={`${view.viewer} opened it ${momentWords(view.at, now)}`}
                meta={`“${view.reason}”`}
              />
            ))}
          </Rows>
        ) : (
          views && <Empty>Nobody has.</Empty>
        )}
      </Section>
    </Page>
  );
}
