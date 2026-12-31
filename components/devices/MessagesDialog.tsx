'use client';

import { useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '@/convex/_generated/api';
import { LOOK_INSIDE } from '@/convex/lib/describe';
import { stopHere } from '@/lib/thisDevice';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { whenWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { SwitchRow } from '../ui/Choices';
import { Dialog } from '../ui/Dialog';
import { Problem } from '../ui/Message';
import { Row, Rows } from '../ui/Rows';
import { LockScreen } from './LockScreen';

type Device = FunctionReturnType<typeof api.devices.mine>[number];

const quiet = { title: 'Alex needs your decision', text: LOOK_INSIDE };
const full = { title: 'Alex wants to issue refunds in Billing', text: 'Refund €20.00 to Robin Meyer' };

type MessagesDialogProps = { devices: Device[]; here: string | null; onClose: () => void };

export function MessagesDialog({ devices, here, onClose }: MessagesDialogProps) {
  const saysMore = devices.some((device) => device.saysMore);
  return (
    <Dialog title="Messages when something needs you" onClose={onClose}>
      <LockScreen caption="A message looks like this:" {...(saysMore ? full : quiet)} />
      <Rows label="Your devices">
        {devices.map((device) => (
          <DeviceRow key={device.endpoint} device={device} isHere={device.endpoint === here} />
        ))}
      </Rows>
      <p className="text-soft">
        Nothing arrives? Your computer or phone must allow this browser to show notifications. Signing out ends the
        messages on that device.
      </p>
    </Dialog>
  );
}

function DeviceRow({ device: { endpoint, name, saysMore, since }, isHere }: { device: Device; isHere: boolean }) {
  const remove = useMutation(api.devices.remove);
  const sayMore = useMutation(api.devices.sayMore);
  const { run, pending, problem } = useRun();
  const now = useNow();
  const stop = async () => {
    await remove({ endpoint });
    if (isHere) await stopHere();
  };
  return (
    <Row
      title={name}
      meta={`${isHere ? 'This device, turned' : 'Turned'} on ${whenWords(since, now)}`}
      aside={
        <Button pending={pending} aria-label={`Stop messages on ${name}`} onClick={() => void run(stop)}>
          Stop
        </Button>
      }
    >
      <ul>
        <SwitchRow
          label="Say what it is about"
          detail="Anyone who sees this screen can then read it."
          checked={saysMore}
          pending={pending}
          onChange={(next) => void run(async () => void (await sayMore({ endpoint, saysMore: next })))}
        />
      </ul>
      <Problem>{problem}</Problem>
    </Row>
  );
}
