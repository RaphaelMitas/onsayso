'use client';

import { useMutation, useQuery } from 'convex/react';
import { useParams } from 'next/navigation';
import { AskFirst } from '@/components/activity/AskFirst';
import { Timeline } from '@/components/activity/Timeline';
import { ButtonLink } from '@/components/ui/Button';
import { ToolMark } from '@/components/ui/marks';
import { Hint } from '@/components/ui/Message';
import { Missing, Page, PageLoading } from '@/components/ui/Page';
import { api } from '@/convex/_generated/api';
import { dayRange } from '@/lib/words';

export default function ToolSearchPage() {
  const { searchId } = useParams<{ searchId: string }>();
  const search = useQuery(api.searches.get, { searchId });
  const openAgreed = useMutation(api.searches.openAgreed);
  if (search === undefined) return <PageLoading title="What happened" />;
  if (!search) {
    return (
      <Missing title="This is closed">
        What you found stays open for 30 minutes. To see it again, open the history of the tool and look again with a
        reason.
      </Missing>
    );
  }
  const { tool, words, reason, from, to, calls, state } = search;
  const isOpen = state.is === 'open';
  return (
    <Page
      back={{ href: `/tools/${tool.slug}?tab=history`, label: tool.name }}
      mark={<ToolMark slug={tool.slug} name={tool.name} size="large" />}
      title={`What happened in ${tool.name}`}
      intro={`Actions with “${words}”, ${dayRange(from, to - 1)}`}
      actions={<ButtonLink href="/what-we-store">What we store</ButtonLink>}
    >
      <Hint>
        <p>
          Your reason: <span className="font-medium">“{reason}”</span>
        </p>
        <p className="text-soft">
          {isOpen ? 'Everyone shown here' : 'Once you open it, everyone you find'} can see it, together with your name.
        </p>
      </Hint>
      {!isOpen && <AskFirst state={state} onOpen={() => openAgreed({ searchId: search.id })} />}
      {isOpen && (
        <Timeline
          calls={calls}
          who=""
          status="Exhausted"
          onMore={() => {}}
          empty="Nothing fits. What was sent is only known for tools that record it, and only as long as activity is kept."
        />
      )}
      {search.isCut && (
        <p className="text-soft">
          There was more. Only the newest actions are shown. Use more exact words or fewer days.
        </p>
      )}
    </Page>
  );
}
