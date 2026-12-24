'use client';

import { useAction, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { enterDemo } from '@/app/actions';
import { useViewer } from '@/components/shell/viewer';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Problem } from '@/components/ui/Message';
import { Missing, Page, PageLoading } from '@/components/ui/Page';
import { SCRIPTED_AGENT } from '@/convex/lib/scriptedAgent';
import { Said, ToolCall } from '@/components/watch/Said';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { firstName } from '@/lib/words';

type Scene = NonNullable<FunctionReturnType<typeof api.demoAgent.scene>>;

export default function WatchPage() {
  const scene = useQuery(api.demoAgent.scene);
  if (scene === undefined) return <PageLoading title="Watch an agent" />;
  if (scene === null) return <Missing title="This is only here in the demo">Connect your own agent instead.</Missing>;
  return (
    <Page
      title="Watch an agent"
      intro="The agent’s lines are scripted. Everything it does is real: the same rules, requests and records as for Claude, ChatGPT or Cursor."
    >
      <ol className="grid gap-4" aria-live="polite">
        <Conversation scene={scene} />
      </ol>
    </Page>
  );
}

function Conversation({ scene }: { scene: Scene }) {
  const { me } = useViewer();
  const { wish, hasStarted, isOpen, check, request, tool } = scene;
  return (
    <>
      <Said by={me.name}>
        <p>{wish}</p>
        {!hasStarted && <GoOn label="Send" />}
      </Said>
      {hasStarted && !check && (
        <ToolCall name="billing_create_refund" answer={`Locked. ${scene.owner.name} decides who can use it.`} />
      )}
      {hasStarted && !check && !isOpen && request && <Asked scene={scene} request={request} />}
      {hasStarted && !check && isOpen && (
        <Said by={SCRIPTED_AGENT} isAgent>
          <p>{tool.name} is open for you now. I can go on with the refund.</p>
          <GoOn label="Go on" />
        </Said>
      )}
      {check && <Checked check={check} toolName={tool.name} />}
    </>
  );
}

function GoOn({ label, look = 'primary' }: { label: string; look?: 'primary' | 'secondary' }) {
  const say = useAction(api.demoAgent.say);
  const { run, pending, problem } = useRun();
  return (
    <>
      <Button
        look={look}
        className="justify-self-start"
        pending={pending}
        onClick={() => void run(async () => void (await say({})))}
      >
        {label}
      </Button>
      <Problem>{problem}</Problem>
    </>
  );
}

function Asked({ scene, request }: { scene: Scene; request: NonNullable<Scene['request']> }) {
  const { owner, tool } = scene;
  const name = firstName(owner.name);
  if (request.status === 'waiting') {
    return (
      <Said by={SCRIPTED_AGENT} isAgent>
        <p>
          I can’t issue refunds for you yet. I asked {name}, who decides about {tool.name}, and told them why. I’ll go
          on as soon as there is an answer.
        </p>
        <form action={enterDemo}>
          <input type="hidden" name="next" value={`/requests/${request.id}?from=watch`} />
          <Button type="submit" look="primary" name="person" value={owner.key}>
            Be {name} and decide
          </Button>
        </form>
      </Said>
    );
  }
  return (
    <Said by={SCRIPTED_AGENT} isAgent>
      {request.status === 'declined' ? (
        <p>
          {firstName(request.decidedBy ?? name)} said no: “{request.note}”
        </p>
      ) : (
        <p>{tool.name} is not open for you right now.</p>
      )}
      <GoOn label="Ask again" />
    </Said>
  );
}

function Checked({ check, toolName }: { check: NonNullable<Scene['check']>; toolName: string }) {
  const { me } = useViewer();
  const words = {
    waiting: 'Almost there. Refunds always need your OK, so look at the exact amount first.',
    running: 'On it.',
    done: 'Done. €14.20 is on its way back to Jule Peters.',
    failed: `${toolName} did not accept the refund. Nothing was paid back.`,
    unknown: `It is not clear if the refund went through. Look in ${toolName} before you try again.`,
    stopped: 'All right, I did not refund anything.',
    expired: 'That took longer than 15 minutes, so I stopped. Nothing was refunded.',
  };
  const isFinished = check.status !== 'waiting' && check.status !== 'running';
  const isDone = check.status === 'done';
  return (
    <>
      <ToolCall name="billing_create_refund" answer={`Allowed for ${me.name}. Needs an OK first.`} />
      <Said by={SCRIPTED_AGENT} isAgent>
        <p>{words[check.status]}</p>
        {check.status === 'waiting' && (
          <ButtonLink href={`/checks/${check.id}`} look="primary" className="justify-self-start">
            Look at it
          </ButtonLink>
        )}
        {isDone && (
          <ButtonLink href="/activity" look="primary" className="justify-self-start">
            See what was recorded
          </ButtonLink>
        )}
        {isFinished && <GoOn label="Watch it again" look={isDone ? 'secondary' : 'primary'} />}
      </Said>
    </>
  );
}
