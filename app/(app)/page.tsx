'use client';

import { useQuery } from 'convex/react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { useState } from 'react';
import { ConnectOffer } from '@/components/connect/ConnectOffer';
import { listWords } from '@/components/requests/waitWords';
import { useViewer } from '@/components/shell/viewer';
import { LockedToolRow, OpenToolRow, SleepingToolRow, WaitingToolRow } from '@/components/tools/ToolRows';
import { useAdding } from '@/components/tools/useAdding';
import { WaitingForYou } from '@/components/tools/WaitingForYou';
import { WhileAway } from '@/components/tools/WhileAway';
import { ButtonLink } from '@/components/ui/Button';
import { SearchField } from '@/components/ui/Fields';
import { PlusIcon } from '@/components/ui/icons';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { Empty, Rows } from '@/components/ui/Rows';
import { WatchOffer } from '@/components/watch/WatchOffer';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { useLatest } from '@/lib/useLatest';

const SEARCH_FROM = 8;

function useIsReady(isDemo: boolean) {
  const checks = useQuery(api.checks.waiting);
  const requests = useQuery(api.requests.inbox);
  const scene = useQuery(api.demoAgent.scene, isDemo ? {} : 'skip');
  const personas = useQuery(api.demo.personas, isDemo ? {} : 'skip');
  return checks && requests && (!isDemo || (scene !== undefined && personas));
}

export default function ToolsPage() {
  const { me, company } = useViewer();
  const all = useQuery(api.tools.home);
  const adding = useAdding();
  const isReady = useIsReady(company.isDemo);
  const [text, setText] = useState('');
  const wanted = text.trim();
  const found = useLatest(useQuery(api.find.tools, wanted ? { text: wanted } : 'skip'));

  if (me.isAdmin && !company.setupDone) redirect('/welcome');
  if (!all || !adding || !isReady) return <PageLoading title="Tools" />;

  const isSearching = wanted !== '' && found !== undefined;
  const hasMatch = isSearching && found.length > 0;
  const tools = hasMatch
    ? all.filter(({ id }) => found.includes(id)).sort((a, b) => found.indexOf(a.id) - found.indexOf(b.id))
    : all;
  const active = tools.filter((tool) => tool.status === 'active');
  const sleeping = tools.filter((tool) => tool.status !== 'active');
  const asked = active.filter((tool) => tool.request?.status === 'waiting');
  const unanswered = asked.flatMap(({ deciders, request }) =>
    request && !request.hasQuestion ? [{ ...deciders, escalated: request.escalated }] : [],
  );
  const open = active.filter((tool) => tool.level);
  const locked = active.filter((tool) => !tool.level && tool.request?.status !== 'waiting');

  return (
    <Page
      title="Tools"
      intro="Your work tools. Open them here, or let your AI app use them for you."
      actions={
        adding.canAdd && (
          <ButtonLink href="/tools/new">
            <PlusIcon className="size-4" />
            Add a tool
          </ButtonLink>
        )
      }
    >
      {!wanted && <WhileAway />}
      {!wanted && <WaitingForYou />}

      {all.length >= SEARCH_FROM && (
        <div className="grid gap-3">
          <SearchField label="Search tools" value={text} onValueChange={setText} />
          <p role="status" className="text-soft empty:-mt-3">
            {hasMatch && <span className="sr-only">{plural(tools.length, 'tool', 'tools')} found</span>}
            {isSearching && !hasMatch && `Nothing matches “${wanted}”. Here is everything there is.`}
          </p>
        </div>
      )}
      {all.length === 0 && <Empty>There are no tools yet. Add the first one to get going.</Empty>}

      {open.length > 0 && (
        <Section title="Your tools">
          <Rows>
            {open.map((tool) => (
              <OpenToolRow key={tool.id} tool={tool} />
            ))}
          </Rows>
        </Section>
      )}

      {!wanted && (company.isDemo ? <WatchOffer /> : !me.hasAgent && <ConnectOffer />)}

      {asked.length > 0 && (
        <Section title="You asked for these" note={unanswered.length > 0 && listWords(unanswered, company.sendsMail)}>
          <Rows>
            {asked.map((tool) => (
              <WaitingToolRow key={tool.id} tool={tool} />
            ))}
          </Rows>
        </Section>
      )}

      {sleeping.length > 0 && (
        <Section title="Not on yet">
          <Rows>
            {sleeping.map((tool) => (
              <SleepingToolRow key={tool.id} tool={tool} />
            ))}
          </Rows>
        </Section>
      )}

      {locked.length > 0 && (
        <Section title="You can ask for these">
          <Rows>
            {locked.map((tool) => (
              <LockedToolRow key={tool.id} tool={tool} />
            ))}
          </Rows>
        </Section>
      )}

      <p className="-mt-3 text-soft">
        Something missing?{' '}
        <Link href="/tools/new" className="font-medium text-ink underline decoration-edge underline-offset-3">
          I need a tool we don’t have
        </Link>
      </p>
    </Page>
  );
}
