'use client';

import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import type { ReactNode } from 'react';
import { api } from '@/convex/_generated/api';
import { DEMO_STAR } from '@/lib/demoStar';
import { firstName } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { ButtonLink } from '../ui/Button';
import { Hint } from '../ui/Message';
import { EnterAs } from './EnterAs';

export type Scene = NonNullable<FunctionReturnType<typeof api.demoAgent.scene>>;

export function useOtherSide() {
  const { me } = useViewer();
  const star = useQuery(api.demo.personas)?.find(({ key }) => key === DEMO_STAR);
  return star && star.name !== me.name ? star : null;
}

export function WatchOffer() {
  const scene = useQuery(api.demoAgent.scene);
  const otherSide = useOtherSide();
  if (!scene) return null;
  if (scene.isOpen && otherSide) return <OtherSide star={otherSide} owner={scene.owner.name} look="secondary" />;
  return (
    <Offer action={<ButtonLink href="/watch">Watch an agent</ButtonLink>}>
      New here? Watch an agent hit a locked tool, get it opened and finish the job. Takes about a minute.
    </Offer>
  );
}

type OtherSideProps = {
  star: { key: string; name: string };
  owner: string;
  look?: 'primary' | 'secondary';
};

export function OtherSide({ star, owner, look }: OtherSideProps) {
  const { me } = useViewer();
  const name = firstName(star.name);
  return (
    <Offer
      action={
        <EnterAs person={star.key} next="/watch" look={look}>
          Be {name} and watch
        </EnterAs>
      }
    >
      See this from {name}’s side: the agent hits a locked tool and{' '}
      {owner === me.name ? 'you decide' : `${firstName(owner)} decides`}.
    </Offer>
  );
}

function Offer({ action, children }: { action: ReactNode; children: ReactNode }) {
  return (
    <Hint>
      <div className="flex flex-wrap items-center justify-between gap-3 py-1">
        <p className="min-w-0 flex-1 basis-60">{children}</p>
        {action}
      </div>
    </Hint>
  );
}
