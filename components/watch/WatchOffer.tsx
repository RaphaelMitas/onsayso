'use client';

import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '@/convex/_generated/api';
import { DEMO_STAR } from '@/lib/demoStar';
import { firstName } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { ButtonLink } from '../ui/Button';
import { Offer } from '../ui/Message';
import { EnterAs } from './EnterAs';

export type Scene = NonNullable<FunctionReturnType<typeof api.demoAgent.scene>>;

export function useOtherSide() {
  const { me } = useViewer();
  const star = useQuery(api.demo.personas)?.find(({ key }) => key === DEMO_STAR);
  return star && star.name !== me.name ? star : null;
}

export function WatchOffer() {
  const { me } = useViewer();
  const scene = useQuery(api.demoAgent.scene);
  const otherSide = useOtherSide();
  if (!scene || scene.check?.status === 'done') return null;
  if (scene.isOpen && otherSide) return <OtherSide star={otherSide} owner={scene.owner.name} look="secondary" />;
  return (
    <Offer action={<ButtonLink href="/watch">Watch it happen</ButtonLink>}>
      New here? See how {firstName(me.name)}’s AI app hits a locked tool, gets it opened and finishes the job. It takes
      about a minute.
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
      See it from {name}’s side: the AI app hits a locked tool and{' '}
      {owner === me.name ? 'you decide' : `${firstName(owner)} decides`}.
    </Offer>
  );
}
