'use client';

import { useQuery } from 'convex/react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import type { ComponentType } from 'react';
import { useViewer } from '@/components/shell/viewer';
import { deciderName, decidesWords, HAS_QUESTION, waitWords } from '@/components/requests/waitWords';
import { TableView } from '@/components/table/TableView';
import { ActionsTab } from '@/components/tools/ActionsTab';
import { AgentChoices } from '@/components/tools/AgentChoices';
import { HistoryTab } from '@/components/tools/HistoryTab';
import { OpenInBrowser } from '@/components/tools/OpenInBrowser';
import { OwnAccount } from '@/components/tools/OwnAccount';
import { PeopleTab } from '@/components/tools/PeopleTab';
import { RequestDialog } from '@/components/tools/RequestDialog';
import { SettingsTab } from '@/components/tools/SettingsTab';
import { newComputerWords, TurnOnButton } from '@/components/tools/ToolRows';
import { TryHere } from '@/components/tools/TryHere';
import { TryIt } from '@/components/tools/TryIt';
import { UsageTab } from '@/components/tools/UsageTab';
import type { ToolDetails } from '@/components/tools/WhyChain';
import { WhyChain, YOUR_APP } from '@/components/tools/WhyChain';
import { Chain } from '@/components/ui/Chain';
import { Button, ButtonLink } from '@/components/ui/Button';
import { ToolMark } from '@/components/ui/marks';
import { Hint } from '@/components/ui/Message';
import { Missing, Page, PageLoading, Section } from '@/components/ui/Page';
import { Empty } from '@/components/ui/Rows';
import { Status } from '@/components/ui/Status';
import { api } from '@/convex/_generated/api';
import type { Level } from '@/convex/lib/access';
import { youGetWords } from '@/lib/doors';
import { useInAddress } from '@/lib/useInAddress';
import { aboutTool, doingWords, firstName } from '@/lib/words';

type Tab = { key: string; label: string; view: ComponentType<{ tool: ToolDetails }> };

const forYou: Tab = { key: 'you', label: 'For you', view: ForYou };
const tabs: Tab[] = [
  forYou,
  { key: 'people', label: 'People', view: PeopleTab },
  { key: 'actions', label: 'Actions', view: ActionsTab },
  { key: 'usage', label: 'Usage', view: UsageTab },
  { key: 'history', label: 'History', view: HistoryTab },
  { key: 'settings', label: 'Settings', view: SettingsTab },
];

function showTab(node: HTMLElement | null) {
  node?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

export default function ToolPage() {
  const { slug } = useParams<{ slug: string }>();
  const { me } = useViewer();
  const wanted = useSearchParams().get('tab');
  const tool = useQuery(api.tools.get, { slug });

  if (tool === undefined) return <PageLoading />;
  if (tool === null) {
    return <Missing title="This tool isn’t here">It may be paused, renamed or not turned on yet.</Missing>;
  }
  const current = (tool.canManage && tabs.find((tab) => tab.key === wanted)) || forYou;

  return (
    <Page
      back={{ href: '/', label: 'Tools' }}
      mark={<ToolMark slug={tool.slug} name={tool.name} size="large" />}
      title={tool.name}
      intro={
        <>
          {aboutTool(tool, tool.owner.name)}{' '}
          {tool.owner.id === me.id ? 'You decide who gets it.' : decidesWords(tool.deciders, ' who gets it')}
        </>
      }
      actions={tool.level && <OpenInBrowser tool={tool} label="Open in browser" look="primary" />}
    >
      {tool.status !== 'active' && (
        <Hint>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              {tool.status === 'draft' ? 'This tool is new. An admin turns it on.' : 'This tool is paused.'} Nobody can
              use it right now. {tool.newComputer && newComputerWords(tool.newComputer)}
            </span>
            <TurnOnButton tool={tool} />
          </div>
        </Hint>
      )}
      {tool.canManage && (
        <nav aria-label={tool.name} className="-mb-3 overflow-x-auto border-b border-line max-md:-mx-4 max-md:px-4">
          <ul className="flex gap-5">
            {tabs.map((tab) => (
              <li key={tab.key}>
                <Link
                  ref={tab === current ? showTab : undefined}
                  href={tab === forYou ? `/tools/${slug}` : `/tools/${slug}?tab=${tab.key}`}
                  aria-current={tab === current ? 'page' : undefined}
                  className="-mb-px flex min-h-9 items-center border-b-2 border-transparent font-medium whitespace-nowrap text-soft transition-colors hover:text-ink focus-visible:-outline-offset-2 aria-[current=page]:border-ink aria-[current=page]:text-ink max-md:min-h-11"
                >
                  {tab.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <current.view key={tool.id} tool={tool} />
    </Page>
  );
}

function ForYou({ tool }: { tool: ToolDetails }) {
  const { me } = useViewer();
  if (!tool.level) return <Locked tool={tool} />;
  if (tool.kind === 'table' && tool.owner.id === me.id) return <TableView tool={tool} />;
  const canAskForMore = tool.level === 'look' && tool.actions.some((action) => action.level === 'change');
  return (
    <>
      <OwnAccount tool={tool} />
      {tool.kind === 'table' && <TableView tool={tool} />}
      <Section title="Why you have it">
        <WhyChain tool={tool} personName={me.name} />
      </Section>
      {tool.kind === 'intranet' && <TryHere tool={tool} />}
      {tool.kind !== 'table' && <TryIt tool={tool} />}
      <Section title="What your AI apps may do" note="These are your rules. Only you can change them.">
        {tool.actions.length > 0 ? (
          <AgentChoices tool={tool} />
        ) : (
          <Empty>AI apps can’t do anything here yet. You can open the tool in the browser.</Empty>
        )}
        {canAskForMore && (
          <div className="mt-3">
            <AskButton tool={tool} label="Ask to change things too" />
          </div>
        )}
      </Section>
    </>
  );
}

function Locked({ tool }: { tool: ToolDetails }) {
  const { me, company } = useViewer();
  const titles = (level: Level) =>
    tool.actions.filter((action) => action.enabled && action.level === level).map((action) => action.title);
  const all = [...titles('look'), ...titles('change')];
  if (tool.status !== 'active') return null;
  const isWaiting = tool.request?.status === 'waiting';
  const hasQuestion = tool.request?.hasQuestion;
  const isDeclined = tool.request?.status === 'declined';
  return (
    <Section title="Not open to you">
      <div className="grid gap-3 border-y border-line py-4">
        <div className="mb-2 max-w-xl">
          <Chain
            person={me.name}
            viewer={me.name}
            agent={tool.request ? tool.request.agent : YOUR_APP}
            tool={tool}
            owner={isDeclined ? (tool.request?.decidedBy ?? 'An admin') : (tool.deciders.decider?.name ?? 'An admin')}
            state={hasQuestion ? 'asked' : isWaiting ? 'waiting' : isDeclined ? 'stopped' : 'locked'}
          />
        </div>
        {isDeclined && tool.request && (
          <p>
            <Status tone="no">{firstName(tool.request.decidedBy ?? 'The owner')} declined</Status>
            {tool.request.note && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="wrap-anywhere">“{tool.request.note}”</span>
              </>
            )}
          </p>
        )}
        {hasQuestion && (
          <p>
            <Status tone="wait">{HAS_QUESTION}</Status>
          </p>
        )}
        {all.length > 0 && <p className="max-w-prose">People use it to {doingWords(all, 'change')}.</p>}
        <p className="max-w-prose text-soft">
          {tool.request && hasQuestion
            ? `${deciderName(tool.deciders)} decides after reading your answer.`
            : tool.request && isWaiting
              ? `You asked for it. ${waitWords(
                  { ...tool.deciders, escalated: tool.request.escalated },
                  company.sendsMail,
                )
                  .filter(Boolean)
                  .join(' ')}`
              : tool.owner.id === me.id
                ? `You run this tool, but you can’t open it for yourself. ${me.isAdmin ? 'Another' : 'An'} admin has to open it for you.`
                : `Say what you need it for. ${decidesWords(tool.deciders)}`}{' '}
          {youGetWords(tool)}
        </p>
        <AskButton tool={tool} label={isDeclined ? 'Ask again' : 'Request access'} />
      </div>
    </Section>
  );
}

function AskButton({ tool, label }: { tool: ToolDetails; label: string }) {
  const [asking, setAsking] = useInAddress('ask', 'yes');
  if (tool.request?.status === 'waiting') {
    const { hasQuestion } = tool.request;
    return (
      <div className="flex flex-wrap items-center gap-3">
        {asking && <span hidden ref={() => setAsking(false)} />}
        {tool.level && (
          <Status tone="wait">{hasQuestion ? HAS_QUESTION : `Waiting for ${deciderName(tool.deciders)}`}</Status>
        )}
        <ButtonLink href={`/requests/${tool.request.id}`} look={hasQuestion ? 'primary' : 'secondary'}>
          {hasQuestion ? 'Answer it' : 'See your request'}
        </ButtonLink>
      </div>
    );
  }
  return (
    <>
      <Button
        look={tool.level ? 'secondary' : 'primary'}
        className="justify-self-start"
        onClick={() => setAsking(true)}
      >
        {label}
      </Button>
      {asking && <RequestDialog tool={tool} onClose={() => setAsking(false)} />}
    </>
  );
}
