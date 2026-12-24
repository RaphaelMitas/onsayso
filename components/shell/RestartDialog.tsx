'use client';

import { useMutation } from 'convex/react';
import { useRouter } from 'next/navigation';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import { ConfirmDialog } from '../ui/Dialog';
import { useNotify } from '../ui/Notice';

export function RestartDialog({ onClose, next = '/' }: { onClose: () => void; next?: string }) {
  const startOver = useMutation(api.demo.startOver);
  const { run, ...state } = useRun();
  const router = useRouter();
  const notify = useNotify();
  const restart = () =>
    run(async () => {
      await startOver({ confirm: true });
      onClose();
      notify('The demo is back at the start');
      router.push(next);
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
