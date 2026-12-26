'use client';

import { usePaginatedQuery, useQuery } from 'convex/react';
import { ChangeList } from '@/components/activity/ChangeList';
import { Timeline } from '@/components/activity/Timeline';
import { AgentAccess } from '@/components/settings/AgentAccess';
import { RetentionNote } from '@/components/settings/Retention';
import { useViewer } from '@/components/shell/viewer';
import { ButtonLink } from '@/components/ui/Button';
import { PersonMark } from '@/components/ui/marks';
import { Page, Section } from '@/components/ui/Page';
import { Empty, Row, Rows } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';
import { useNow } from '@/lib/useNow';
import { dayRange, momentWords } from '@/lib/words';

const PAGE = 30;

export default function ActivityPage() {
  const { results, status, loadMore } = usePaginatedQuery(api.activity.mine, {}, { initialNumItems: PAGE });
  const openings = useQuery(api.activity.opened);
  const views = useQuery(api.activity.viewsOfMe);
  const changes = useQuery(api.changes.aboutMe);
  const { me } = useViewer();
  const now = useNow();
  return (
    <Page
      title="My activity"
      intro="What you and your agents did, and how your requests were answered. Only you see what you did, unless an admin or the owner of a tool looks with a reason. You find that further down."
      actions={<ButtonLink href="/what-we-store">What we store</ButtonLink>}
    >
      <RetentionNote />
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
      <AgentAccess personId={me.id} />
      <Section
        title="Changes about you"
        note="Access, groups and settings that you changed, or that others changed for you. Admins see these too."
      >
        {changes?.length === 0 ? <Empty>Nothing yet.</Empty> : changes && <ChangeList changes={changes} />}
      </Section>
    </Page>
  );
}
