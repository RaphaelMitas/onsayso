'use client';

import { useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '@/convex/_generated/api';
import { stopHere } from '@/lib/thisDevice';
import { useRun } from '@/lib/useRun';
import { dayMonth } from '@/lib/words';
import { Button } from '../ui/Button';
import { SwitchRow } from '../ui/Choices';
import { Dialog } from '../ui/Dialog';
import { Problem } from '../ui/Message';
import { Row, Rows } from '../ui/Rows';
import { LockScreen } from './LockScreen';

type Messages = FunctionReturnType<typeof api.devices.mine>;

type MessagesDialogProps = { messages: Messages; here: string | null; onClose: () => void };

export function MessagesDialog({ messages, here, onClose }: MessagesDialogProps) {
  const { devices, saysMore } = messages;
  const sayMore = useMutation(api.devices.sayMore);
  const { run, pending, problem } = useRun();
  if (devices.length === 0) {
    return (
      <Dialog title="No messages any more" onClose={onClose}>
        <p>You see what needs you when you open this page.</p>
      </Dialog>
    );
  }
  return (
    <Dialog title="Messages when something needs you" onClose={onClose}>
      <LockScreen saysMore={saysMore} />
      <ul>
        <SwitchRow
          label="Say what it is about"
          detail="Anyone who sees your lock screen can read it."
          checked={saysMore}
          pending={pending}
          onChange={(next) => void run(async () => void (await sayMore({ saysMore: next })))}
        />
      </ul>
      <Rows label="Your devices">
        {devices.map((device) => (
          <Device key={device.endpoint} device={device} isHere={device.endpoint === here} />
        ))}
      </Rows>
      {window.location.protocol === 'https:' && (
        <p>To add your phone, open {window.location.host} there, sign in and press the same button.</p>
      )}
      <p className="text-soft">
        You only decide here, after signing in, never in the message. Signing out ends messages on that device.
      </p>
      <Problem>{problem}</Problem>
    </Dialog>
  );
}

function Device({ device, isHere }: { device: Messages['devices'][number]; isHere: boolean }) {
  const remove = useMutation(api.devices.remove);
  const { run, pending, problem } = useRun();
  const stop = async () => {
    await remove({ endpoint: device.endpoint });
    if (isHere) await stopHere();
  };
  return (
    <Row
      title={device.name}
      meta={isHere ? 'This device' : `Since ${dayMonth(device.since)}`}
      aside={
        <Button pending={pending} aria-label={`Stop messages on ${device.name}`} onClick={() => void run(stop)}>
          Stop
        </Button>
      }
    >
      <Problem>{problem}</Problem>
    </Row>
  );
}
