'use client';

import { Slider as BaseSlider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from '@ui-sdk/react/slider';
import type { ReactNode } from 'react';

type SliderProps<T> = {
  label: string;
  stops: T[];
  value: T;
  read: (stop: T) => string;
  tick: (stop: T) => string;
  onChange: (stop: T) => void;
  above?: (stop: T) => ReactNode;
};

const LABELS = 5;

export function Slider<T>({ label, stops, value, read, tick, onChange, above }: SliderProps<T>) {
  const last = stops.length - 1;
  const index = stops.indexOf(value);
  const labelled = Math.ceil(stops.length / LABELS);
  const at = (position: number) => ({ left: `${(position / last) * 100}%` });
  return (
    <BaseSlider<number>
      min={0}
      max={last}
      step={1}
      largeStep={2}
      value={index}
      onValueChange={(next) => onChange(stops[next])}
      className="px-3"
    >
      {above && (
        <div aria-hidden="true" className="relative h-24">
          {stops.map((stop, position) => (
            <div key={position} style={at(position)} className="absolute bottom-0 -translate-x-1/2">
              {above(stop)}
            </div>
          ))}
        </div>
      )}
      <SliderControl className="flex h-11 cursor-pointer touch-none items-center">
        <SliderTrack className="relative h-1.5 w-full rounded-full bg-edge">
          <SliderIndicator className="h-full rounded-full bg-accent" />
          <SliderThumb
            aria-label={label}
            aria-valuetext={read(value)}
            className="size-6 rounded-full border-2 border-accent bg-raised shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
          />
        </SliderTrack>
      </SliderControl>
      <div aria-hidden="true" className="relative h-5 text-xs text-soft tabular-nums">
        {stops.map(
          (stop, position) =>
            position % labelled === 0 && (
              <span key={position} style={at(position)} className="absolute -translate-x-1/2">
                {tick(stop)}
              </span>
            ),
        )}
      </div>
    </BaseSlider>
  );
}
