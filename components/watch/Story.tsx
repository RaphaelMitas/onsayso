'use client';

import { useState } from 'react';
import { useIsHydrated } from '@/lib/useIsHydrated';
import { Button } from '../ui/Button';
import type { ChainState } from '../ui/Chain';
import { Chain } from '../ui/Chain';
import { PlayIcon } from '../ui/icons';

type Beat = { state: ChainState; line: string; note?: string; seconds: number };

type Cast = {
  person: string;
  agent: string;
  tool: { slug: string; name: string };
  owner: string;
  result: string;
  beats: Beat[];
};

export const refundStory: Cast = {
  person: 'Mira Adler',
  agent: 'Claude',
  tool: { slug: 'billing', name: 'Billing' },
  owner: 'Selin Kaya',
  result: '€14.20 refunded',
  beats: [
    { state: 'locked', line: 'Mira asks Claude: “Refund ride 88213.”', note: 'Locked', seconds: 1.6 },
    { state: 'waiting', line: 'Billing is locked, so Claude asks Selin.', seconds: 1.9 },
    { state: 'open', line: 'Selin says yes.', note: 'Selin says yes', seconds: 1.6 },
    { state: 'confirm', line: 'Claude shows Mira the exact refund first.', seconds: 1.6 },
    { state: 'done', line: 'Mira says OK, and €14.20 is refunded.', seconds: 0.9 },
  ],
};

export const anyStory: Cast = {
  person: 'You',
  agent: 'Your AI app',
  tool: { slug: 'tool', name: 'A work tool' },
  owner: 'The owner',
  result: 'Done',
  beats: [
    { state: 'locked', line: 'You ask your AI app to do something.', note: 'Locked', seconds: 1.6 },
    { state: 'waiting', line: 'The tool is locked, so it asks the owner.', seconds: 1.9 },
    { state: 'open', line: 'The owner says yes.', note: 'The owner says yes', seconds: 1.6 },
    { state: 'confirm', line: 'Your AI app shows you the exact change first.', seconds: 1.6 },
    { state: 'done', line: 'You say OK, and it gets done.', seconds: 0.9 },
  ],
};

export function Story({ cast }: { cast: Cast }) {
  const isHydrated = useIsHydrated();
  const [round, setRound] = useState(0);
  const [at, setAt] = useState(0);
  const { beats, ...chain } = cast;
  const last = beats.length - 1;
  const isPlaying = at <= last;
  const beat = beats[Math.min(at, last)];
  const skip = () => setAt(beats.length);
  const again = () => {
    setRound(round + 1);
    setAt(0);
  };
  return (
    <section
      aria-label="How it works"
      className="rounded-2xl border border-line bg-raised p-4 pb-3 shadow-[0_12px_40px_-18px_rgb(0_0_0/0.22)] sm:p-6 sm:pb-4"
    >
      <Chain {...chain} state={beat.state} note={beat.note} viewer={chain.person === 'You' ? 'You' : undefined} />
      <ol className="mt-5 grid gap-1.5 border-t border-line pt-4">
        {beats.map(({ line }, index) => (
          <li
            key={line}
            className={`flex gap-2.5 transition-colors duration-500 ${index <= at ? 'text-ink' : 'text-soft'} ${index === Math.min(at, last) ? 'font-medium' : ''}`}
          >
            <span aria-hidden="true" className="w-3 flex-none text-soft tabular-nums">
              {index + 1}
            </span>
            {line}
          </li>
        ))}
      </ol>
      {isHydrated && isPlaying && (
        <span
          key={`${round}-${at}`}
          aria-hidden="true"
          onAnimationEnd={() => setAt(at + 1)}
          style={{ animationDuration: `${beat.seconds}s` }}
          className="invisible absolute animate-beat"
        />
      )}
      <div className="mt-2 flex justify-end">
        <Button look="quiet" className="-mr-2 text-soft" onClick={isPlaying ? skip : again}>
          {!isPlaying && <PlayIcon className="size-4" />}
          {isPlaying ? 'Skip to the end' : 'Play again'}
        </Button>
      </div>
    </section>
  );
}
