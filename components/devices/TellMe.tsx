'use client';

import { useAction, useMutation, useQuery } from 'convex/react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { productName } from '@/lib/product';
import { nameHere, startHere, useAbilityHere, useHere } from '@/lib/thisDevice';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { PhoneIcon } from '../ui/icons';
import { Problem } from '../ui/Message';
import { MessagesDialog } from './MessagesDialog';

function whereWords(names: string[], isOnHere: boolean) {
  if (!isOnHere) return names.length === 1 ? names[0] : plural(names.length, 'device', 'devices');
  return names.length === 1 ? 'this device' : `this device and ${names.length - 1} more`;
}

function Line({ action, children }: { action?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line px-4 py-3">
      <PhoneIcon className="size-5 text-soft" />
      <p role="status" className="min-w-0 flex-1 basis-40">
        {children}
      </p>
      {action}
    </div>
  );
}

export function TellMe({ children, isOffer = false }: { children: string; isOffer?: boolean }) {
  const { me, company } = useViewer();
  const devices = useQuery(api.devices.mine);
  const loadKey = useAction(api.devices.publicKey);
  const add = useMutation(api.devices.add);
  const { endpoint, step, problem } = useHere();
  const ability = useAbilityHere();
  const [open, setOpen] = useState(false);
  if (company.isPublicDemo) {
    return isOffer ? null : (
      <Line>{children} Not in this demo, because many people share it. In your own company it works.</Line>
    );
  }
  if (!devices || endpoint === undefined || !ability) return null;

  const isOn = devices.length > 0;
  const isOnHere = devices.some((device) => device.endpoint === endpoint);
  if (isOn ? isOffer : ability === 'none') return null;

  const turnOn = () =>
    startHere({
      loadKey: () => loadKey({}),
      add: (address) => add({ ...address, personId: me.id, name: nameHere() }),
    });
  const names = devices.map(({ name }) => name);
  return (
    <div className="grid gap-2">
      <Line
        action={
          <div className="flex flex-wrap gap-2">
            {isOn && <Button onClick={() => setOpen(true)}>Change</Button>}
            {!isOnHere && ability === 'ready' && (
              <Button pending={step !== null} onClick={() => void turnOn()}>
                {problem ? 'Try again' : isOn ? 'Here too' : 'Tell me on this device'}
              </Button>
            )}
          </div>
        }
      >
        {isOn ? `You get a message on ${whereWords(names, isOnHere)} when something needs you.` : children}
        {!isOnHere &&
          ability === 'needsHomeScreen' &&
          ` On an ${nameHere()}, tap Share, then “Add to Home Screen”, and open ${productName} from there.`}
      </Line>
      {step === 'allowing' && <p role="status">Your browser asks if messages are allowed. Say yes there.</p>}
      {step === 'gettingReady' && (
        <div role="status">
          <p>Allowed. Your browser is now signing up for messages.</p>
          <p className="animate-late text-soft">
            The first time takes about half a minute, on a busy computer longer. You can go on working here. “It works”
            arrives as a message when it is ready.
          </p>
        </div>
      )}
      <Problem>{problem}</Problem>
      {open && isOn && <MessagesDialog devices={devices} here={endpoint} onClose={() => setOpen(false)} />}
    </div>
  );
}
