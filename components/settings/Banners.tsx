'use client';

import { useQuery } from 'convex/react';
import type { ReactNode } from 'react';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { useNow } from '@/lib/useNow';
import { momentWords } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { ButtonLink } from '../ui/Button';
import { PauseIcon } from '../ui/icons';
import { ResumeButton } from './StopSwitch';

export function Banners() {
  const { me } = useViewer();
  const notices = useQuery(api.settings.notices);
  const now = useNow();
  if (!notices) return null;
  const { paused, directoryFailingSince, toAgree } = notices;
  return (
    <div role="status" className="print:hidden">
      {paused && (
        <Banner mark={<PauseIcon className="mt-0.5 size-4.5" />} aside={me.isAdmin && <ResumeButton />}>
          <span className="font-semibold">All AI apps are paused.</span> {paused.by} {momentWords(paused.at, now)}: “
          {paused.reason}”. Your tools still open here in the browser.
        </Banner>
      )}
      {toAgree > 0 && (
        <Banner aside={<ButtonLink href="/agree">See what it is about</ButtonLink>}>
          <span className="font-semibold">{plural(toAgree, 'request needs', 'requests need')} your agreement.</span>{' '}
          Nothing opens before you answer.
        </Banner>
      )}
      {directoryFailingSince !== null && (
        <Banner aside={<ButtonLink href="/settings#directory">See the problem</ButtonLink>}>
          <span className="font-semibold">
            The company directory has not updated since{' '}
            {momentWords(directoryFailingSince, now).replace(/^(at|on) /, '')}.
          </span>{' '}
          Until it works again, people who leave keep their access. Pause them by hand.
        </Banner>
      )}
    </div>
  );
}

function Banner({ mark, aside, children }: { mark?: ReactNode; aside: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-fill px-4 py-2.5 md:px-8">
      <div className="flex min-w-0 flex-1 basis-72 gap-2.5">
        {mark}
        <p className="max-w-prose">{children}</p>
      </div>
      {aside}
    </div>
  );
}
