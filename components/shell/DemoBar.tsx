'use client';

import { Button as BaseButton } from '@ui-sdk/react/button';
import { useQuery } from 'convex/react';
import type { ComponentProps } from 'react';
import { useState } from 'react';
import { leave } from '@/app/actions';
import { api } from '@/convex/_generated/api';
import { stopHere } from '@/lib/thisDevice';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Personas } from './Personas';
import { RestartDialog } from './RestartDialog';
import { useViewer } from './viewer';

export const SHARED_DEMO = 'Everyone shares this demo, so don’t type anything private.';

const link =
  'min-h-8 rounded px-1 font-medium text-ink underline decoration-edge underline-offset-3 hover:decoration-ink max-md:min-h-11';

export function DemoBar() {
  const { me, company } = useViewer();
  const others = (useQuery(api.demo.personas) ?? []).filter((persona) => persona.name !== me.name);
  const [open, setOpen] = useState<'switch' | 'restart' | null>(null);
  const close = () => setOpen(null);
  return (
    <div className="flex flex-wrap items-center gap-x-4 border-b border-line bg-side px-4 text-soft md:py-0.5 print:hidden">
      <p className="mr-auto py-1">
        You are <strong className="font-semibold text-ink">{me.name}</strong>
        <span className="max-sm:hidden">. Everything here is invented.</span>
        {company.isPublicDemo && <span> {SHARED_DEMO}</span>}
      </p>
      <BaseButton className={link} onClick={() => setOpen('switch')}>
        <span className="max-sm:hidden">Be someone else</span>
        <span className="sm:hidden">Switch</span>
      </BaseButton>
      <BaseButton className={link} onClick={() => setOpen('restart')}>
        <span className="max-sm:hidden">Start the demo over</span>
        <span className="sm:hidden">Start over</span>
      </BaseButton>
      {open === 'switch' && <SwitchDialog personas={others} onClose={close} />}
      {open === 'restart' && <RestartDialog onClose={close} />}
    </div>
  );
}

function SwitchDialog({ personas, onClose }: ComponentProps<typeof Personas> & { onClose: () => void }) {
  return (
    <Dialog title="Who do you want to be?" onClose={onClose}>
      <Personas personas={personas} />
      <form action={leave} onSubmit={() => void stopHere()}>
        <Button type="submit" look="quiet" className="-ml-3 text-soft">
          Leave the demo
        </Button>
      </form>
    </Dialog>
  );
}
