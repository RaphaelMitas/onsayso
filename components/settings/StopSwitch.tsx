'use client';

import { Button as BaseButton } from '@ui-sdk/react/button';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useInAddress } from '@/lib/useInAddress';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { momentWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { TextArea } from '../ui/Fields';
import { PauseIcon } from '../ui/icons';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';

export function StopSwitch() {
  const paused = useQuery(api.settings.notices)?.paused;
  const now = useNow();
  const [open, setOpen] = useInAddress('do', 'pause');
  const close = () => setOpen(false);
  if (paused === undefined) return null;
  return (
    <Section
      title={paused ? 'All AI apps are paused' : 'Pause all AI apps'}
      note={
        paused
          ? `${paused.by} paused them ${momentWords(paused.at, now)}: “${paused.reason}”`
          : 'If something looks wrong, stop every AI app in the company at once. People can still open their tools in the browser.'
      }
      aside={
        paused ? (
          <ResumeButton />
        ) : (
          <Button look="danger" onClick={() => setOpen(true)}>
            Pause all AI apps
          </Button>
        )
      }
    >
      {open && <PauseDialog onPaused={close} onClose={close} />}
    </Section>
  );
}

export function PauseLink({ onPaused }: { onPaused?: () => void }) {
  const notices = useQuery(api.settings.notices);
  const [open, setOpen] = useState(false);
  if (!notices || notices.paused) return null;
  return (
    <>
      <BaseButton
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-h-8.5 w-full items-center gap-2.5 rounded-lg px-2.5 text-left font-medium text-soft transition-colors hover:bg-fill hover:text-ink max-md:min-h-11"
      >
        <PauseIcon />
        Pause all AI apps
      </BaseButton>
      {open && <PauseDialog onPaused={onPaused} onClose={() => setOpen(false)} />}
    </>
  );
}

export function ResumeButton() {
  const resume = useMutation(api.settings.resumeAgents);
  const { run, pending, problem } = useRun();
  return (
    <>
      <Button
        pending={pending}
        onClick={() =>
          void run(async () => {
            await resume();
            notify('AI apps work again');
          })
        }
      >
        Let them work again
      </Button>
      <Problem>{problem}</Problem>
    </>
  );
}

function PauseDialog({ onPaused, onClose }: { onPaused?: () => void; onClose: () => void }) {
  const pause = useMutation(api.settings.pauseAgents);
  const sendsEmail = useQuery(api.settings.whatWeStore)?.sendsEmail;
  const { run, ...state } = useRun();
  const [reason, setReason] = useState('');
  return (
    <ConfirmDialog
      title="Pause all AI apps?"
      confirm="Pause all AI apps"
      disabled={!reason.trim()}
      onConfirm={() =>
        run(async () => {
          await pause({ reason });
          notify('All AI apps are paused');
          onPaused?.();
        })
      }
      onClose={onClose}
      {...state}
    >
      <p>
        From now on no AI app can use any tool, for anyone. Nobody loses their access, and the tools still work in the
        browser. Any admin can end the pause with one click.
      </p>
      <TextArea
        label="Why?"
        hint={`Everyone sees this with your name.${sendsEmail ? ' Tool owners and admins get an email.' : ''}`}
        value={reason}
        onValueChange={setReason}
        maxLength={300}
        autoFocus
        required
      />
    </ConfirmDialog>
  );
}
