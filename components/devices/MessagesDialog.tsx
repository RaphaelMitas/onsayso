'use client';

import { useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '@/convex/_generated/api';
import { stopHere } from '@/lib/thisDevice';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { whenWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { SwitchRow } from '../ui/Choices';
import { Dialog } from '../ui/Dialog';
import { Problem } from '../ui/Message';
import { Row, Rows } from '../ui/Rows';

type Device = FunctionReturnType<typeof api.devices.mine>[number];

type MessagesDialogProps = { devices: Device[]; here: string | null; onClose: () => void };

export function MessagesDialog({ devices, here, onClose }: MessagesDialogProps) {
  return (
    <Dialog title="Messages when something needs you" onClose={onClose}>
      <p>Unless you turn on more, a message says only who needs you, for example “Alex needs your decision”.</p>
      <Rows label="Your devices">
        {devices.map((device) => (
          <DeviceRow key={device.endpoint} device={device} isHere={device.endpoint === here} />
        ))}
      </Rows>
      <p className="text-soft">
        Nothing arrives? Your computer or phone must allow this browser to show notifications. Signing out ends the
        messages on that device. All your devices hear of each change here.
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
          detail="For example “Refund €20.00 to Robin Meyer”. Anyone who sees this screen can then read it."
          checked={saysMore}
          pending={pending}
          onChange={(next) => void run(async () => void (await sayMore({ endpoint, saysMore: next })))}
        />
      </ul>
      <Problem>{problem}</Problem>
    </Row>
  );
}
