'use client';

import { useAction, useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { agentName, dayMonth, sinceWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { TextField } from '../ui/Fields';
import { AgentMark } from '../ui/marks';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';
import { Row, Rows } from '../ui/Rows';
import { Status } from '../ui/Status';

export type App = FunctionReturnType<typeof api.connection.get>['apps'][number];

type MakeKeyProps = { name: string | null; onMade: (made: { key: string; name: string }) => void };

export function MakeKey({ name, onMade }: MakeKeyProps) {
  const create = useAction(api.agentKeys.create);
  const { run, pending, problem } = useRun();
  const [typed, setTyped] = useState('');
  const chosen = name ?? typed.trim();
  const make = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => onMade({ ...(await create({ name: chosen })), name: chosen }));
  };
  return (
    <form onSubmit={make} className="grid max-w-md justify-items-start gap-3">
      {!name && (
        <div className="w-full">
          <TextField
            label="What is your AI app called?"
            hint="This name shows up in your activity."
            value={typed}
            onValueChange={setTyped}
            maxLength={40}
            required
          />
        </div>
      )}
      <Problem>{problem}</Problem>
      <Button type="submit" look="primary" pending={pending} disabled={!chosen}>
        Create my key
      </Button>
    </form>
  );
}

export function YourApps({ apps }: { apps: App[] }) {
  const now = useNow();
  const [leaving, setLeaving] = useState<{ keyId: Id<'agentKeys'>; name: string } | null>(null);
  if (apps.length === 0) return null;
  return (
    <Section title="Your AI apps" note="Each of them can do what you can do, never more.">
      <Rows>
        {apps.map(({ id, name, verified, keyId, madeAt, lastUsedAt }) => (
          <Row
            key={id}
            mark={<AgentMark />}
            title={keyId ? name : agentName(name, verified)}
            meta={
              lastUsedAt ? (
                <>
                  <Status tone="ok">Connected</Status>
                  <span aria-hidden="true"> · </span>last used {sinceWords(lastUsedAt, now)}
                </>
              ) : (
                <>
                  <Status tone="off">Not used yet</Status>
                  <span aria-hidden="true"> · </span>key made on {dayMonth(madeAt)}
                </>
              )
            }
            aside={
              keyId && (
                <Button onClick={() => setLeaving({ keyId, name })} aria-label={`Disconnect ${name}`}>
                  Disconnect
                </Button>
              )
            }
          />
        ))}
      </Rows>
      {leaving && <Disconnect {...leaving} onClose={() => setLeaving(null)} />}
    </Section>
  );
}

function Disconnect({ keyId, name, onClose }: { keyId: Id<'agentKeys'>; name: string; onClose: () => void }) {
  const revoke = useMutation(api.agentKeys.revoke);
  const { run, ...state } = useRun();
  const confirm = () =>
    run(async () => {
      await revoke({ keyId });
      notify(`${name} can no longer act for you`);
    });
  return (
    <ConfirmDialog
      title={`Disconnect ${name}?`}
      confirm="Disconnect"
      danger
      onConfirm={confirm}
      onClose={onClose}
      {...state}
    >
      <p>{name} loses access to all your tools right away. You can connect it again any time.</p>
    </ConfirmDialog>
  );
}
