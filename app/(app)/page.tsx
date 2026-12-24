'use client';

import { useQuery } from 'convex/react';
import { redirect } from 'next/navigation';
import { useState } from 'react';
import { RequestRow } from '@/components/requests/RequestRow';
import { useViewer } from '@/components/shell/viewer';
import { LockedToolRow, OpenToolRow, SleepingToolRow, WaitingToolRow } from '@/components/tools/ToolRows';
import { ButtonLink } from '@/components/ui/Button';
import { SearchField } from '@/components/ui/Fields';
import { NextIcon, PlusIcon } from '@/components/ui/icons';
import { ToolMark } from '@/components/ui/marks';
import { Hint } from '@/components/ui/Message';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { Empty, Row, Rows } from '@/components/ui/Rows';
import { Status } from '@/components/ui/Status';
import { api } from '@/convex/_generated/api';
import { callSentence } from '@/lib/callSentence';
import { clock } from '@/lib/words';

export default function ToolsPage() {
  const { me, company } = useViewer();
  const tools = useQuery(api.tools.home);
  const checks = useQuery(api.checks.waiting) ?? [];
  const inbox = useQuery(api.requests.inbox, me.isAdmin || me.ownsTools ? {} : 'skip')?.yours ?? [];
  const [text, setText] = useState('');

  if (me.isAdmin && !company.setupDone) redirect('/welcome');
  if (!tools) return <PageLoading title="Tools" />;

  const words = text.trim().toLowerCase();
  const found = tools.filter((tool) => `${tool.name} ${tool.description}`.toLowerCase().includes(words));
  const active = found.filter((tool) => tool.status === 'active');
  const sleeping = found.filter((tool) => tool.status !== 'active');
  const waiting = active.filter((tool) => tool.request?.status === 'waiting');
  const open = active.filter((tool) => tool.level);
  const locked = active.filter((tool) => !tool.level && tool.request?.status !== 'waiting');
  const shownChecks = words ? [] : checks;
  const shownInbox = words ? [] : inbox;

  return (
    <Page
      title="Tools"
      actions={
        <ButtonLink href="/tools/new">
          <PlusIcon className="size-4" />
          Add a tool
        </ButtonLink>
      }
    >
      <SearchField label="Search tools" value={text} onChange={(event) => setText(event.target.value)} />

      {company.isDemo && !words && <WatchBlock />}
      {!me.hasAgent && !words && <ConnectBlock />}

      {found.length === 0 && (
        <Empty>
          {words
            ? `No tool matches “${text.trim()}”. You can add it if your company uses it.`
            : 'There are no tools yet. Add the first one to get going.'}
        </Empty>
      )}

      {shownChecks.length + shownInbox.length + waiting.length > 0 && (
        <Section title="Waiting">
          <Rows>
            {shownChecks.map((check) => (
              <Row
                key={check.id}
                href={`/checks/${check.id}`}
                mark={<ToolMark slug={check.tool.slug} name={check.tool.name} />}
                title={callSentence({ ...check, door: 'agent', tool: check.tool.name, action: check.title }, 'You')}
                meta={
                  <>
                    <Status tone="wait">Waiting for you</Status>
                    <span aria-hidden="true"> · </span>
                    Runs out at {clock(check.expiresAt)}
                  </>
                }
                aside={<NextIcon className="size-4 text-soft" />}
              />
            ))}
            {shownInbox.map((request) => (
              <RequestRow key={request.id} request={request} />
            ))}
            {waiting.map((tool) => (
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

      {open.length > 0 && (
        <Section title="Ready to use">
          <Rows>
            {open.map((tool) => (
              <OpenToolRow key={tool.id} tool={tool} />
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
    </Page>
  );
}

function WatchBlock() {
  return (
    <Hint>
      <div className="flex flex-wrap items-center justify-between gap-3 py-1">
        <p className="min-w-0 flex-1 basis-60">
          New here? Watch an agent hit a locked tool, get it opened and finish the job. Takes about a minute.
        </p>
        <ButtonLink href="/watch">Watch an agent</ButtonLink>
      </div>
    </Hint>
  );
}

function ConnectBlock() {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg bg-tint px-4 py-3.5">
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="font-semibold">Connect your AI agent</h2>
        <p className="text-soft">Set it up once. Claude, Cursor or ChatGPT can then use the same tools as you.</p>
      </div>
      <ButtonLink href="/connect" look="primary">
        Connect
      </ButtonLink>
    </div>
  );
}
