import type { ReactNode } from 'react';

const tones = {
  ok: 'border-ok bg-ok',
  wait: 'border-wait bg-linear-to-r from-wait from-50% to-transparent to-50%',
  no: 'border-no bg-no',
  off: 'border-soft',
};

export type Tone = keyof typeof tones;

export function Status({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className="font-medium text-ink">
      <span
        aria-hidden="true"
        className={`mr-1.5 inline-block size-2.25 rounded-full border-[1.5px] align-baseline ${tones[tone]}`}
      />
      {children}
    </span>
  );
}
