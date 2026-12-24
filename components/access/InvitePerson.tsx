'use client';

import { useMutation } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { TextField } from '../ui/Fields';
import { PlusIcon } from '../ui/icons';
import { useNotify } from '../ui/Notice';

export function InvitePerson() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon className="size-4" />
        Invite a person
      </Button>
      {open && <InviteDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function InviteDialog({ onClose }: { onClose: () => void }) {
  const invite = useMutation(api.people.invite);
  const { run, ...state } = useRun();
  const notify = useNotify();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const send = () =>
    run(async () => {
      await invite({ name, email });
      notify(`${name.trim()} can sign in now`);
      onClose();
    });
  return (
    <ConfirmDialog
      title="Invite a person"
      confirm="Invite"
      disabled={!name.trim() || !email.trim()}
      onConfirm={() => void send()}
      onClose={onClose}
      {...state}
    >
      <TextField
        label="Name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        autoComplete="off"
        required
      />
      <TextField
        label="Work email"
        hint="They have to sign in with exactly this address."
        type="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        autoComplete="off"
        required
      />
      <p className="text-soft">
        This does not send an email. Tell them to sign in at{' '}
        <span className="font-medium text-ink">{window.location.host}</span>. You can already open tools for them.
      </p>
    </ConfirmDialog>
  );
}
