'use client';

import { useAction, useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { dayMonth, momentWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { CopyBlock } from '../ui/Copy';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { TextField } from '../ui/Fields';
import { PlusIcon } from '../ui/icons';
import { Problem } from '../ui/Message';
import { useNotify } from '../ui/Notice';
import { Section } from '../ui/Page';
import { Empty, Row, Rows } from '../ui/Rows';

type Key = FunctionReturnType<typeof api.agentKeys.list>[number];

export function Keys({ needed, onCreated }: { needed: boolean; onCreated: (key: string) => void }) {
  const keys = useQuery(api.agentKeys.list);
  const now = useNow();
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<Key | null>(null);
  return (
    <Section
      title="Personal keys"
      note={
        needed
          ? 'Your agent uses a key to act as you. Make one per agent, so you can take each one back.'
          : 'Only for agents that can’t sign in through the browser. Whoever has the key acts as you.'
      }
      aside={
        <Button onClick={() => setCreating(true)}>
          <PlusIcon className="size-4" />
          Create key
        </Button>
      }
    >
      {keys && keys.length > 0 ? (
        <Rows>
          {keys.map((key) => (
            <Row
              key={key.id}
              title={key.name}
              meta={`Made on ${dayMonth(key.createdAt)}, ${key.lastUsedAt ? `last used ${momentWords(key.lastUsedAt, now)}` : 'never used'}`}
              aside={
                <Button onClick={() => setRevoking(key)} aria-label={`Take back ${key.name}`}>
                  Take back
                </Button>
              }
            />
          ))}
        </Rows>
      ) : (
        keys && <Empty>{needed ? 'No key yet. Create one first, the steps below need it.' : 'You have no keys.'}</Empty>
      )}
      {creating && <CreateKey onCreated={onCreated} onClose={() => setCreating(false)} />}
      {revoking && <RevokeKey item={revoking} onClose={() => setRevoking(null)} />}
    </Section>
  );
}

function CreateKey({ onCreated, onClose }: { onCreated: (key: string) => void; onClose: () => void }) {
  const create = useAction(api.agentKeys.create);
  const { run, pending, problem } = useRun();
  const [name, setName] = useState('');
  const [key, setKey] = useState<string | null>(null);

  if (key) {
    return (
      <Dialog title="Your new key" onClose={onClose}>
        <p>Copy it now. It is shown only this once. The steps on this page contain it until you leave.</p>
        <CopyBlock label="Personal key" text={key} />
        <Button look="primary" className="justify-self-start" onClick={onClose}>
          Done
        </Button>
      </Dialog>
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const created = await create({ name });
      setKey(created.key);
      onCreated(created.key);
    });
  };
  return (
    <Dialog title="Create a personal key" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <TextField
          label="Which agent is it for?"
          hint="This name shows up in your activity, for example Claude or Cursor."
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={40}
          required
        />
        <Problem>{problem}</Problem>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" look="primary" pending={pending} disabled={!name.trim()}>
            Create key
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Dialog>
  );
}

function RevokeKey({ item, onClose }: { item: Key; onClose: () => void }) {
  const revoke = useMutation(api.agentKeys.revoke);
  const { run, ...state } = useRun();
  const notify = useNotify();
  const confirm = () =>
    run(async () => {
      await revoke({ keyId: item.id });
      notify(`${item.name} can no longer act as you`);
      onClose();
    });
  return (
    <ConfirmDialog
      title={`Take back the key for ${item.name}?`}
      confirm="Take it back"
      danger
      onConfirm={() => void confirm()}
      onClose={onClose}
      {...state}
    >
      <p>{item.name} loses access to all your tools right away. You can create a new key any time.</p>
    </ConfirmDialog>
  );
}
