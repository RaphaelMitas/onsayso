'use client';

import { useAction, usePaginatedQuery, useQuery } from 'convex/react';
import { useState } from 'react';
import type { Call } from '@/components/activity/Timeline';
import { callStates } from '@/components/activity/Timeline';
import { RestartDialog } from '@/components/shell/RestartDialog';
import { useViewer } from '@/components/shell/viewer';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Facts } from '@/components/ui/Facts';
import { Problem } from '@/components/ui/Message';
import { Missing, Page, PageLoading, Section } from '@/components/ui/Page';
import { Status } from '@/components/ui/Status';
import { EnterAs } from '@/components/watch/EnterAs';
import { Said, ToolCall } from '@/components/watch/Said';
import type { Scene } from '@/components/watch/WatchOffer';
import { OtherSide, useOtherSide } from '@/components/watch/WatchOffer';
import { api } from '@/convex/_generated/api';
import { SCRIPTED_AGENT } from '@/convex/lib/scriptedAgent';
import { useRun } from '@/lib/useRun';
import { clock, firstName } from '@/lib/words';

const RECENT_CALLS = 10;
const TITLE = 'Watch an agent';
const refund = { title: 'Issue refunds', name: 'billing_create_refund' };

type Request = NonNullable<Scene['request']>;
type Check = NonNullable<Scene['check']>;

export default function WatchPage() {
  const { me } = useViewer();
  const scene = useQuery(api.demoAgent.scene);
  const otherSide = useOtherSide();
  if (scene === undefined) return <PageLoading title={TITLE} />;
  if (scene === null) return <Missing title="This is only here in the demo">Connect your own agent instead.</Missing>;
  if (scene.isOpen && !scene.hasStarted && otherSide) {
    return (
      <Page title={TITLE} intro={`${scene.tool.name} is already open for you, so your agent does not have to ask.`}>
        <OtherSide star={otherSide} owner={scene.owner.name} />
      </Page>
    );
  }
  const name = firstName(me.name);
  return (
    <Page
      title={TITLE}
      intro={`${name} ${scene.isOpen ? 'wanted a refund made, but the agent had no access' : 'wants a refund made, but the agent has no access yet'}. See who decides, what ${name} confirms and what is recorded. The agent’s lines are scripted. The rules, requests and records are the real ones.`}
    >
      <Conversation scene={scene} />
    </Page>
  );
}

function showLatest(node: HTMLElement | null) {
  node?.scrollIntoView({ block: 'nearest' });
}

function Conversation({ scene }: { scene: Scene }) {
  const { me } = useViewer();
  const { results } = usePaginatedQuery(api.activity.mine, {}, { initialNumItems: RECENT_CALLS });
  const { wish, hasStarted, isOpen, check, request, tool } = scene;
  const call = check && results.find(({ agent }) => agent === SCRIPTED_AGENT);
  const isFinished = check && check.status !== 'waiting' && check.status !== 'running';
  const stage = [hasStarted, isOpen, request?.status, check?.status, call?.id].join();
  return (
    <div className="grid gap-9">
      <ol className="grid gap-6" aria-live="polite">
        <Said by={me.name}>
          <p>{wish}</p>
          {!hasStarted && <Say label="Send" />}
        </Said>
        {hasStarted && !isOpen && !check && <Locked scene={scene} />}
        {hasStarted && isOpen && request?.status === 'approved' && (
          <>
            <Locked scene={scene} />
            <Said by={request.decidedBy ?? scene.owner.name}>
              <p>Opened {tool.name} for you: look up and change.</p>
            </Said>
          </>
        )}
        {hasStarted && isOpen && !check && (
          <Said by={SCRIPTED_AGENT} isAgent>
            <p>Going on with the refund.</p>
            <div className="animate-late">
              <Say label="Go on" look="quiet" />
            </div>
          </Said>
        )}
        {check && <Checked check={check} call={call} toolName={tool.name} />}
      </ol>
      {isFinished && call && <Recorded call={call} slug={tool.slug} />}
      <div key={stage} ref={showLatest} className="scroll-mb-24" />
    </div>
  );
}

function Say({ label, look = 'primary' }: { label: string; look?: 'primary' | 'quiet' }) {
  const say = useAction(api.demoAgent.say);
  const { run, pending, problem } = useRun();
  return (
    <>
      <Button
        look={look}
        className={look === 'quiet' ? '-ml-3 text-soft' : ''}
        pending={pending}
        onClick={() => void run(async () => void (await say({})))}
      >
        {label}
      </Button>
      <Problem>{problem}</Problem>
    </>
  );
}

function Locked({ scene }: { scene: Scene }) {
  const { owner, tool, request, isOpen } = scene;
  const isStuck = !request || request.status === 'withdrawn' || (request.status === 'approved' && !isOpen);
  return (
    <>
      <Said by={SCRIPTED_AGENT} isAgent>
        <ToolCall action={refund} answer={`Locked. ${owner.name} decides who can use it.`} />
        {isStuck ? (
          <>
            <p>I can’t issue refunds in {tool.name} for you right now.</p>
            <Say label="Ask again" />
          </>
        ) : (
          <p>{askedWords(request, scene)}</p>
        )}
        {request?.status === 'waiting' && (
          <EnterAs person={owner.key} next={`/requests/${request.id}?from=watch`}>
            Be {firstName(owner.name)} and decide
          </EnterAs>
        )}
      </Said>
      {request?.status === 'declined' && (
        <Said by={request.decidedBy ?? owner.name}>
          <p>{request.note ? `Declined: “${request.note}”` : 'Declined.'}</p>
          <Say label="Let the agent ask again" />
        </Said>
      )}
    </>
  );
}

function askedWords({ agent }: Request, { owner, tool }: Scene) {
  const name = firstName(owner.name);
  if (agent === SCRIPTED_AGENT) {
    return `I can’t issue refunds for you yet. I asked ${name}, who decides about ${tool.name}, and said why. I’ll go on as soon as there is an answer.`;
  }
  const asked = agent ? `${agent} already asked ${name} for you` : `You already asked ${name}`;
  return `${tool.name} is locked. ${asked}, so I’ll wait for the answer.`;
}

function Checked({ check, call, toolName }: { check: Check; call: Call | null | undefined; toolName: string }) {
  const { me } = useViewer();
  const results = {
    waiting: null,
    running: 'On it.',
    done: 'Done. €14.20 is on its way back to Jule Peters.',
    failed: `${toolName} did not accept the refund. Nothing was paid back.`,
    unknown: `It is not clear if the refund went through. Look in ${toolName} before you try again.`,
    stopped: 'All right, I did not refund anything.',
    expired: 'That took longer than 15 minutes, so I stopped. Nothing was refunded.',
  };
  const result = results[check.status];
  const canRetry = check.status !== 'done' && check.status !== 'running';
  return (
    <>
      <Said by={SCRIPTED_AGENT} isAgent>
        <ToolCall action={refund} answer={`Allowed for ${me.name}. Needs an OK first.`} />
        <p>Refunds always need your OK, so look at the exact amount first.</p>
        {check.status === 'waiting' && (
          <ButtonLink href={`/checks/${check.id}`} look="primary">
            Look at it
          </ButtonLink>
        )}
      </Said>
      {call?.confirmedAt && (
        <Said by={me.name}>
          <p>Confirmed: {call.label ?? call.action}</p>
        </Said>
      )}
      {result && (
        <Said by={SCRIPTED_AGENT} isAgent>
          <p>{result}</p>
          {canRetry && <Say label="Try again" />}
        </Said>
      )}
    </>
  );
}

function Recorded({ call, slug }: { call: Call; slug: string }) {
  const { me } = useViewer();
  const [restarting, setRestarting] = useState(false);
  const opening = useQuery(api.activity.opened)?.find((each) => each.slug === slug && each.kind === 'opened');
  const { tone, word } = callStates[call.status];
  return (
    <Section title="What was recorded" note="Only you see this, unless an admin opens it with a reason.">
      <Facts
        facts={[
          { label: 'Person', value: me.name },
          { label: 'Agent', value: call.agent },
          { label: 'Tool', value: call.tool },
          { label: 'Action', value: call.label ?? call.action },
          { label: 'Result', value: <Status tone={tone}>{word}</Status> },
          ...(call.confirmedAt ? [{ label: 'Confirmed by', value: `${me.name} at ${clock(call.confirmedAt)}` }] : []),
          ...(opening ? [{ label: 'Opened by', value: `${opening.by ?? 'Someone'} at ${clock(opening.at)}` }] : []),
        ]}
      />
      <div className="mt-5 flex flex-wrap gap-2">
        <ButtonLink href="/activity" look={call.status === 'done' ? 'primary' : 'secondary'}>
          See your activity
        </ButtonLink>
        <Button onClick={() => setRestarting(true)}>Watch from the start</Button>
      </div>
      {restarting && <RestartDialog next="/watch" onClose={() => setRestarting(false)} />}
    </Section>
  );
}
