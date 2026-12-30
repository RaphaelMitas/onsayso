'use client';

import { useAction, useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { nameHere, startHere, useAbilityHere, useEndpointHere } from '@/lib/thisDevice';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { PhoneIcon } from '../ui/icons';
import { Problem } from '../ui/Message';
import { HomeScreenDialog } from './HomeScreenDialog';
import { MessagesDialog } from './MessagesDialog';

function useTellMeHere() {
  const loadKey = useAction(api.devices.publicKey);
  const add = useMutation(api.devices.add);
  return async () => {
    await add({ ...(await startHere(() => loadKey({}))), name: nameHere() });
  };
}

function whereWords(names: string[], isOnHere: boolean) {
  if (!isOnHere) return names.length === 1 ? names[0] : plural(names.length, 'device', 'devices');
  return names.length === 1 ? 'this device' : `this device and ${names.length - 1} more`;
}

export function TellMe({ children }: { children: string }) {
  const messages = useQuery(api.devices.mine);
  const endpoint = useEndpointHere();
  const ability = useAbilityHere();
  const tellMeHere = useTellMeHere();
  const { run, pending, problem } = useRun();
  const [open, setOpen] = useState<'messages' | 'homeScreen' | null>(null);
  if (!messages || endpoint === undefined || !ability) return null;

  const { devices } = messages;
  const isOnHere = devices.some((device) => device.endpoint === endpoint);
  if (devices.length === 0 && ability === 'none') return null;

  const turnOn = async () => {
    if (ability === 'needsHomeScreen') return setOpen('homeScreen');
    if (await run(tellMeHere)) setOpen('messages');
  };
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3 rounded-xl border border-line px-4 py-3">
        <PhoneIcon className="size-5 text-soft" />
        <p role="status" className="min-w-0 flex-1 basis-40">
          {devices.length > 0
            ? `You get a message on ${whereWords(
                devices.map(({ name }) => name),
                isOnHere,
              )} when something needs you.`
            : children}
        </p>
        <div className={`flex flex-wrap gap-2 ${isOnHere ? '' : 'max-sm:w-full max-sm:*:flex-1'}`}>
          {devices.length > 0 && <Button onClick={() => setOpen('messages')}>Change</Button>}
          {!isOnHere && ability !== 'none' && (
            <Button pending={pending} onClick={() => void turnOn()}>
              {devices.length > 0 ? 'Here too' : 'Tell me on this device'}
            </Button>
          )}
        </div>
      </div>
      {pending && (
        <p role="status" className="animate-late text-soft">
          Your browser is setting this up. The first time can take half a minute.
        </p>
      )}
      <Problem>{problem}</Problem>
      {open === 'messages' && <MessagesDialog messages={messages} here={endpoint} onClose={() => setOpen(null)} />}
      {open === 'homeScreen' && <HomeScreenDialog onClose={() => setOpen(null)} />}
    </div>
  );
}
