'use client';

import { useAction, usePaginatedQuery, useQuery } from 'convex/react';
import type { ComponentProps } from 'react';
import { useState } from 'react';
import type { Call } from '@/components/activity/Timeline';
import { callStates } from '@/components/activity/Timeline';
import { pictures } from '@/components/checks/answers';
import { LockScreen } from '@/components/devices/LockScreen';
import { RestartDialog } from '@/components/shell/RestartDialog';
import { useViewer } from '@/components/shell/viewer';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Chain } from '@/components/ui/Chain';
import { Facts } from '@/components/ui/Facts';
import { Problem } from '@/components/ui/Message';
import { Missing, Page, PageLoading, Section } from '@/components/ui/Page';
import { Status } from '@/components/ui/Status';
import { EnterAs } from '@/components/watch/EnterAs';
import { Coming, Said, ToolCall } from '@/components/watch/Said';
import type { Scene } from '@/components/watch/WatchOffer';
import { OtherSide, useOtherSide } from '@/components/watch/WatchOffer';
import { api } from '@/convex/_generated/api';
import { LOOK_INSIDE } from '@/convex/lib/describe';
import { SCRIPTED_AGENT } from '@/convex/lib/scriptedAgent';
import { useRun } from '@/lib/useRun';
import { whoSeesMe } from '@/lib/whoSees';
import { clock, durationWords, firstName } from '@/lib/words';

const RECENT_CALLS = 10;
const TITLE = 'Watch it happen';
const RESULT = '€14.20 refunded';
const refundIn = (tool: string) => ({ title: 'Refund €14.20 to Jule Peters', tool, name: 'billing_create_refund' });

type Request = NonNullable<Scene['request']>;
type Check = NonNullable<Scene['check']>;

export default function WatchPage() {
  const { me } = useViewer();
  const scene = useQuery(api.demoAgent.scene);
  if (scene === undefined) return <PageLoading title={TITLE} />;
  if (scene === null) return <Missing title="This is only here in the demo">Connect your own AI app instead.</Missing>;
  const name = firstName(me.name);
  if (scene.isOpen && !scene.hasStarted) return <NothingToAsk scene={scene} />;
  return (
    <Page
      title={TITLE}
      intro={`${name} wants one refund made. The AI app’s lines are written in advance. The rules, the request and the record are the real ones.`}
    >
      <Conversation scene={scene} />
    </Page>
  );
}

function NothingToAsk({ scene }: { scene: Scene }) {
  const { me } = useViewer();
  const [restarting, setRestarting] = useState(false);
  const otherSide = useOtherSide();
  const { tool, owner } = scene;
  return (
    <Page
      title={TITLE}
      intro={`${tool.name} is already open for ${firstName(me.name)}, so the AI app has nothing to ask.`}
    >
      <Picture scene={scene} />
      {otherSide && <OtherSide star={otherSide} owner={owner.name} />}
      <div className="flex flex-wrap gap-2">
        <Button look={otherSide ? 'secondary' : 'primary'} onClick={() => setRestarting(true)}>
          Start the demo over
        </Button>
        <Say label="Watch the refund anyway" look="secondary" />
      </div>
      {restarting && <RestartDialog next="/watch" onClose={() => setRestarting(false)} />}
    </Page>
  );
}

function pictureOf({ check, isAllowed, request }: Scene): Pick<ComponentProps<typeof Chain>, 'state' | 'note'> {
  if (check) {
    const state = pictures[check.status];
    const notes = { stopped: 'Nothing was refunded', open: 'Working on it' };
    return { state, note: state === 'stopped' || state === 'open' ? notes[state] : undefined };
  }
  if (isAllowed) return { state: 'open' };
  const states = { waiting: 'waiting', declined: 'stopped', approved: 'locked', withdrawn: 'locked' } as const;
  return { state: request ? states[request.status] : 'locked' };
}

function Picture({ scene, took }: { scene: Scene; took?: number }) {
  const { me } = useViewer();
  return (
    <div className="sticky top-2 z-10 rounded-xl border border-line bg-raised px-4 py-3.5 shadow-[0_6px_20px_-14px_rgb(0_0_0/0.35)] sm:px-8">
      <Chain
        person={me.name}
        agent={SCRIPTED_AGENT}
        tool={scene.tool}
        owner={scene.owner.name}
        result={RESULT}
        {...pictureOf(scene)}
      />
      {took !== undefined && (
        <p role="status" className="mt-3 text-center text-xl leading-7 font-semibold tracking-tight sm:text-2xl">
          From asking to done: {durationWords(took)}
        </p>
      )}
    </div>
  );
}

function showLatest(node: HTMLElement | null) {
  node?.scrollIntoView({ block: 'nearest' });
}

function comingAfter({ hasStarted, isAllowed, check, owner, tool }: Scene, name: string) {
  const steps = [
    `${name} asks the AI app.`,
    `${tool.name} is locked, so the AI app asks ${firstName(owner.name)}.`,
    `${firstName(owner.name)} decides.`,
    `${name} checks the exact refund and says OK.`,
    'The refund is made, and the record says who, what and when.',
  ].map((text, index) => ({ number: index + 1, text }));
  if (check) return check.status === 'waiting' ? steps.slice(4) : [];
  if (isAllowed) return steps.slice(3);
  return steps.slice(hasStarted ? 2 : 1);
}

function Conversation({ scene }: { scene: Scene }) {
  const { me } = useViewer();
  const { results } = usePaginatedQuery(api.activity.mine, {}, { initialNumItems: RECENT_CALLS });
  const { wish, hasStarted, isOpen, isAllowed, check, request, tool } = scene;
  const own = results.filter(({ agent }) => agent === SCRIPTED_AGENT);
  const call = check && own[0];
  const isFinished = check && check.status !== 'waiting' && check.status !== 'running';
  const hasYes = request?.status === 'approved' && (isAllowed || check !== null);
  const isDone = isFinished && call?.status === 'done';
  const askedAt = own[1]?.status === 'refused' ? own[1].at : call?.at;
  const took = isDone && askedAt ? (call.confirmedAt ?? call.at) - askedAt : undefined;
  const stage = [hasStarted, isAllowed, request?.status, check?.status, call?.id].join();
  return (
    <div className="grid gap-8">
      <Picture scene={scene} took={took} />
      <ol className="grid gap-6" aria-live="polite">
        <Said by={me.name}>
          <p>{wish}</p>
          {!hasStarted && <Say label="Send" />}
        </Said>
        {hasStarted && !isAllowed && !check && <Locked scene={scene} />}
        {hasStarted && hasYes && (
          <>
            <Locked scene={scene} />
            <Said by={request.decidedBy ?? scene.owner.name}>
              <p>
                {isOpen
                  ? `Opened ${tool.name} for ${firstName(me.name)}: look up and change.`
                  : 'Allowed exactly this, once.'}
              </p>
            </Said>
          </>
        )}
        {hasStarted && isAllowed && !check && (
          <Said by={SCRIPTED_AGENT} isAgent>
            <p>Going on with the refund.</p>
            <div className="animate-late">
              <Say label="Go on" look="quiet" />
            </div>
          </Said>
        )}
        {check && <Checked check={check} call={call} toolName={tool.name} />}
        <li key={stage} ref={showLatest} aria-hidden="true" className="-mt-6 h-0 scroll-mb-24" />
        {comingAfter(scene, firstName(me.name)).map(({ number, text }) => (
          <Coming key={number} number={number}>
            {text}
          </Coming>
        ))}
      </ol>
      {isFinished && call && <Recorded call={call} scene={scene} />}
    </div>
  );
}

function Say({ label, look = 'primary' }: { label: string; look?: 'primary' | 'secondary' | 'quiet' }) {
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
  const { me } = useViewer();
  const { owner, tool, request, isAllowed } = scene;
  const isStuck =
    !request || request.status === 'withdrawn' || (request.status === 'approved' && !isAllowed && !scene.check);
  return (
    <>
      <Said by={SCRIPTED_AGENT} isAgent>
        <ToolCall action={refundIn(tool.name)} answer={`Locked. ${owner.name} decides who can use it.`} />
        {isStuck ? (
          <>
            <p>I can’t make this refund for you right now.</p>
            <Say label="Ask again" />
          </>
        ) : (
          <p>{askedWords(request, scene)}</p>
        )}
        {request?.status === 'waiting' && (
          <>
            <LockScreen
              caption={`${firstName(owner.name)} can turn on messages. Then this arrives on their phone:`}
              title={`${firstName(me.name)} needs your decision`}
              text={LOOK_INSIDE}
            />
            <EnterAs person={owner.key} next={`/requests/${request.id}?from=watch`}>
              Be {firstName(owner.name)} and decide
            </EnterAs>
          </>
        )}
      </Said>
      {request?.status === 'declined' && (
        <Said by={request.decidedBy ?? owner.name}>
          <p>{request.note ? `Declined: “${request.note}”` : 'Declined.'}</p>
          <Say label="Let the AI app ask again" />
        </Said>
      )}
    </>
  );
}

function askedWords({ agent }: Request, { owner, tool }: Scene) {
  const name = firstName(owner.name);
  if (agent === SCRIPTED_AGENT) {
    return `I can’t make this refund for you yet. I asked ${name}, who decides about ${tool.name}, and said why. I’ll go on as soon as there is an answer.`;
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
        <ToolCall action={refundIn(toolName)} answer={`Allowed for ${me.name}. Needs an OK first.`} />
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

function Recorded({ call, scene }: { call: Call; scene: Scene }) {
  const { me } = useViewer();
  const [restarting, setRestarting] = useState(false);
  const { slug } = scene.tool;
  const opening = useQuery(api.activity.opened)?.find((each) => each.slug === slug && each.kind === 'opened');
  const { tone, word } = callStates[call.status];
  const isDone = call.status === 'done';
  return (
    <>
      {isDone && (
        <p className="rounded-xl border border-line bg-side px-5 py-4">
          How would this go in your company today? Who would have to be asked, and where could you see afterwards who
          did it?
        </p>
      )}
      <Section title="What was recorded" note={whoSeesMe}>
        <Facts
          facts={[
            { label: 'Person', value: me.name },
            { label: 'AI app', value: call.agent },
            { label: 'Tool', value: call.tool },
            { label: 'Action', value: call.label ?? call.action },
            { label: 'Result', value: <Status tone={tone}>{word}</Status> },
            ...(call.confirmedAt ? [{ label: 'Confirmed by', value: `${me.name} at ${clock(call.confirmedAt)}` }] : []),
            ...(opening ? [{ label: 'Opened by', value: `${opening.by ?? 'Someone'} at ${clock(opening.at)}` }] : []),
          ]}
        />
        <div className="mt-5 flex flex-wrap gap-2">
          <ButtonLink href="/activity" look={isDone ? 'primary' : 'secondary'}>
            See your activity
          </ButtonLink>
          <Button onClick={() => setRestarting(true)}>Watch from the start</Button>
        </div>
        {restarting && <RestartDialog next="/watch" onClose={() => setRestarting(false)} />}
      </Section>
    </>
  );
}
