'use client';

import { Slider as BaseSlider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from '@ui-sdk/react/slider';
import type { ReactNode } from 'react';

type SliderProps = {
  label: string;
  stops: number[];
  value: number;
  read: (stop: number) => string;
  onChange: (stop: number) => void;
  above: (stop: number) => ReactNode;
};

export function Slider({ label, stops, value, read, onChange, above }: SliderProps) {
  const last = stops.length - 1;
  const at = (position: number) => ({ left: `${(position / last) * 100}%` });
  return (
    <BaseSlider<number>
      min={0}
      max={last}
      step={1}
      value={stops.indexOf(value)}
      format={(position) => read(stops[position])}
      onValueChange={(next) => onChange(stops[next])}
      className="px-3"
    >
      <div aria-hidden="true" className="relative h-24">
        {stops.map((stop, position) => (
          <div key={position} style={at(position)} className="absolute bottom-0 -translate-x-1/2">
            {above(stop)}
          </div>
        ))}
      </div>
      <SliderControl className="flex h-11 cursor-pointer touch-none items-center">
        <SliderTrack className="relative h-1.5 w-full rounded-full bg-edge">
          <SliderIndicator className="h-full rounded-full bg-accent" />
          <SliderThumb
            aria-label={label}
            className="size-6 rounded-full border-2 border-accent bg-raised shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
          />
        </SliderTrack>
      </SliderControl>
      <div aria-hidden="true" className="relative h-5 text-xs text-soft tabular-nums">
        {stops.map((stop, position) => (
          <span key={position} style={at(position)} className="absolute -translate-x-1/2">
            {/^[125]0*$/.test(String(stop)) && stop.toLocaleString('en-GB')}
          </span>
        ))}
      </div>
    </BaseSlider>
  );
}
