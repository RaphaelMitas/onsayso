import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from '@ui-sdk/react/meter';
import type { ReactNode } from 'react';

type BarProps = {
  label: string;
  value: number;
  most: number;
  words: (value: number) => string;
  labelClass?: string;
  valueClass?: string;
  children?: ReactNode;
};

export function Bar({ label, value, most, words, labelClass = 'sr-only', valueClass = 'w-24', children }: BarProps) {
  return (
    <Meter value={value} max={Math.max(most, 1)} format={words} className="flex min-h-6 items-center gap-2.5">
      <MeterLabel className={labelClass}>{label}</MeterLabel>
      <MeterTrack className="flex-1 rounded-r-sm bg-fill [print-color-adjust:exact]">
        <MeterIndicator className="flex h-3 gap-0.5 overflow-hidden rounded-r-sm transition-[width] duration-300">
          {children ?? <span className="flex-1 bg-series-1" />}
        </MeterIndicator>
      </MeterTrack>
      <MeterValue className={`text-right font-medium tabular-nums ${valueClass}`} />
    </Meter>
  );
}
