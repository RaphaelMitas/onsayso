'use client';

import { useAction } from 'convex/react';
import { useSyncExternalStore } from 'react';
import { api } from '@/convex/_generated/api';
import { refuse } from '@/convex/lib/refuse';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { Problem } from '../ui/Message';
import { useNotify } from '../ui/Notice';
import { Section } from '../ui/Page';
import { Status } from '../ui/Status';
import type { ToolDetails } from './WhyChain';

export function OwnAccount({ tool }: { tool: ToolDetails }) {
  const connect = useAction(api.cloud.connectAccount);
  const confirm = useAction(api.cloud.confirmAccount);
  const disconnect = useAction(api.cloud.disconnectAccount);
  const { run, pending, problem } = useRun();
  const notify = useNotify();
  const { account } = tool;
  const startedKey = `connecting-${tool.id}`;
  const hasStarted = useSyncExternalStore(
    () => () => {},
    () => sessionStorage.getItem(startedKey) !== null,
    () => false,
  );
  if (!account || (account.type === 'shared' && !tool.canManage)) return null;
  const shared = account.type === 'shared';

  const isConnected = async () => {
    const { connected } = await confirm({ toolId: tool.id });
    if (connected) notify(`Your ${tool.name} account is connected`);
    return connected;
  };
  const start = () =>
    run(async () => {
      if (await isConnected()) return;
      const { url } = await connect({ toolId: tool.id });
      sessionStorage.setItem(startedKey, 'yes');
      window.location.assign(url);
    });
  const check = () =>
    run(async () => {
      if (!(await isConnected())) refuse(`${tool.name} is not connected yet. Finish the sign-in there first.`);
    });
  const stop = () =>
    run(async () => {
      await disconnect({ toolId: tool.id });
      sessionStorage.removeItem(startedKey);
      notify(`${tool.name} account disconnected`);
    });

  return (
    <Section title={shared ? 'The shared account' : 'Your own account'}>
      <div className="grid gap-3 border-y border-line py-3.5">
        <p className="max-w-prose">
          <Status tone={account.connected ? 'ok' : 'wait'}>{account.connected ? 'Connected' : 'Not connected'}</Status>
          <span aria-hidden="true"> · </span>
          <span className="text-soft">
            {shared
              ? `Everyone’s agents use this one ${tool.name} account. ${tool.name} can’t tell people apart, but the record here can.`
              : account.connected
                ? `Your agents act in ${tool.name} as you.`
                : `You also need your own account in ${tool.name}. Connect it once, then your agents act there as you.`}
          </span>
        </p>
        <Problem>{problem}</Problem>
        <div className="flex flex-wrap gap-2">
          {account.connected ? (
            <Button pending={pending} onClick={() => void stop()}>
              Disconnect
            </Button>
          ) : (
            <>
              {hasStarted && (
                <Button look="primary" pending={pending} onClick={() => void check()}>
                  I have connected it
                </Button>
              )}
              <Button look={hasStarted ? 'secondary' : 'primary'} pending={pending} onClick={() => void start()}>
                {hasStarted ? 'Start again' : `Connect ${tool.name}`}
              </Button>
            </>
          )}
        </div>
      </div>
    </Section>
  );
}
