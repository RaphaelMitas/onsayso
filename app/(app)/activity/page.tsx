'use client';

import { usePaginatedQuery, useQuery } from 'convex/react';
import { ChangeList } from '@/components/activity/ChangeList';
import { Timeline } from '@/components/activity/Timeline';
import { RetentionNote } from '@/components/settings/Retention';
import { ButtonLink } from '@/components/ui/Button';
import { PersonMark } from '@/components/ui/marks';
import { Page, Section } from '@/components/ui/Page';
import { Empty, Row, Rows } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';
import { useNow } from '@/lib/useNow';
import { whoSeesMe } from '@/lib/whoSees';
import { dayRange, momentWords } from '@/lib/words';

const PAGE = 30;

export default function ActivityPage() {
  const { results, status, loadMore } = usePaginatedQuery(api.activity.mine, {}, { initialNumItems: PAGE });
  const openings = useQuery(api.activity.opened);
  const views = useQuery(api.activity.viewsOfMe);
  const changes = useQuery(api.changes.aboutMe);
  const now = useNow();
  return (
    <Page
      title="My activity"
      intro={`${whoSeesMe} It shows what you and your AI apps did, and how your requests were answered.`}
      actions={<ButtonLink href="/what-we-store">What we store</ButtonLink>}
    >
      <RetentionNote />
      <Timeline
        calls={results}
        openings={openings}
        who="You"
        status={status}
        onMore={() => loadMore(PAGE)}
        empty="Nothing yet. Once you open a tool or your AI app uses one, it shows up here."
      />
      <Section title="Who opened your record">
        {views && views.length > 0 ? (
          <Rows>
            {views.map((view) => (
              <Row
                key={view.id}
                mark={<PersonMark name={view.viewer ?? '?'} />}
                title={
                  view.search
                    ? `${view.viewer} looked into ${view.search.tool} ${momentWords(view.at, now)} and saw something you did`
                    : `${view.viewer} opened all of it ${momentWords(view.at, now)}`
                }
                meta={
                  <>
                    “{view.reason}”{view.search && `, about ${dayRange(view.search.from, view.search.to - 1)}`}.
                    {view.agreedBy && ` ${view.agreedBy} agreed to it.`}
                  </>
                }
              />
            ))}
          </Rows>
        ) : (
          views && <Empty>Nobody has.</Empty>
        )}
      </Section>
      <Section
        title="Changes about you"
        note="Access, groups and settings that you changed, or that others changed for you. Admins see these too."
      >
        {changes?.length === 0 ? <Empty>Nothing yet.</Empty> : changes && <ChangeList changes={changes} />}
      </Section>
    </Page>
  );
}
