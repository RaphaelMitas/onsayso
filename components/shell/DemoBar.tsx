'use client';

import { useMutation, useQuery } from 'convex/react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { leave } from '@/app/actions';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { useNotify } from '../ui/Notice';
import { Personas } from './Personas';
import { useViewer } from './viewer';

const link =
  'min-h-8 rounded px-1 font-medium text-ink underline decoration-edge underline-offset-3 hover:decoration-ink max-md:min-h-11';

export function DemoBar() {
  const { me } = useViewer();
  const [open, setOpen] = useState<'switch' | 'restart' | null>(null);
  const close = () => setOpen(null);
  return (
    <div className="flex flex-wrap items-center gap-x-4 border-b border-line bg-tint px-4 text-soft md:py-0.5 print:hidden">
      <p className="mr-auto py-1">
        You are <strong className="font-semibold text-ink">{me.name}</strong>
        <span className="max-sm:hidden">. Everything here is invented.</span>
      </p>
      <button className={link} onClick={() => setOpen('switch')}>
        <span className="max-sm:hidden">Be someone else</span>
        <span className="sm:hidden">Switch</span>
      </button>
      <button className={link} onClick={() => setOpen('restart')}>
        <span className="max-sm:hidden">Start the demo over</span>
        <span className="sm:hidden">Start over</span>
      </button>
      {open === 'switch' && <SwitchDialog onClose={close} />}
      {open === 'restart' && <RestartDialog onClose={close} />}
    </div>
  );
}

function SwitchDialog({ onClose }: { onClose: () => void }) {
  const personas = useQuery(api.demo.personas);
  const { me } = useViewer();
  return (
    <Dialog title="Who do you want to be?" onClose={onClose}>
      {personas && <Personas personas={personas.filter((persona) => persona.name !== me.name)} />}
      <form action={leave}>
        <Button type="submit" look="quiet" className="-ml-3 text-soft">
          Leave the demo
        </Button>
      </form>
    </Dialog>
  );
}

function RestartDialog({ onClose }: { onClose: () => void }) {
  const startOver = useMutation(api.demo.startOver);
  const { run, ...state } = useRun();
  const router = useRouter();
  const notify = useNotify();
  const restart = () =>
    run(async () => {
      await startOver({ confirm: true });
      onClose();
      notify('The demo is back at the start');
      router.push('/');
    });
  return (
    <ConfirmDialog
      title="Start the demo over?"
      confirm="Start over"
      onConfirm={() => void restart()}
      onClose={onClose}
      {...state}
    >
      <p>All changes are undone, for everyone who is looking at this demo right now.</p>
    </ConfirmDialog>
  );
}
