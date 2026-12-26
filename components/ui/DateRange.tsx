'use client';

import {
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  DatePicker,
  DatePickerContent,
  DatePickerInput,
  DatePickerTrigger,
} from '@ui-sdk/react/date-picker';
import { useId } from 'react';
import type { Days } from '@/lib/dates';
import { BackIcon, CalendarIcon, NextIcon } from './icons';

const input =
  'min-h-9 w-32 rounded-lg border border-edge bg-raised px-3 py-1.5 text-ink transition-colors hover:border-soft focus-visible:outline-offset-0 data-invalid:border-no max-md:min-h-11 max-md:flex-1 max-md:text-base';
const round = 'grid size-9 place-items-center rounded-lg text-soft hover:bg-fill hover:text-ink max-md:size-11';

type DateRangeProps = { label: string; value: Days; latest: string; maxDays?: number; onChange: (days: Days) => void };

export function DateRange({ label, value, latest, maxDays, onChange }: DateRangeProps) {
  const labelId = useId();
  return (
    <DatePicker
      mode="range"
      locale="en-GB"
      presentation="auto"
      value={[value.first, value.last]}
      max={latest}
      maxDays={maxDays}
      onValueChange={(next) => {
        if (Array.isArray(next)) onChange({ first: next[0], last: next[1] });
      }}
    >
      <div role="group" aria-labelledby={labelId} className="grid gap-1.5">
        <span id={labelId} className="font-medium">
          {label}
        </span>
        <div className="flex items-center gap-1.5">
          <DatePickerInput aria-label="First day" className={input} />
          <span className="text-soft">to</span>
          <DatePickerInput end aria-label="Last day" className={input} />
          <DatePickerTrigger className={round}>
            <CalendarIcon />
          </DatePickerTrigger>
        </div>
      </div>
      <DatePickerContent className="rounded-xl border border-edge bg-raised p-3 text-ink shadow-lg outline-none data-[presentation=sheet]:w-full data-[presentation=sheet]:rounded-b-none data-[presentation=sheet]:pb-8">
        <div className="flex items-center justify-between pb-1">
          <CalendarPrevious className={round}>
            <BackIcon />
          </CalendarPrevious>
          <CalendarHeading className="font-semibold" />
          <CalendarNext className={round}>
            <NextIcon />
          </CalendarNext>
        </div>
        <CalendarGrid className="mx-auto border-collapse">
          <CalendarWeekdays>
            {(index) => (
              <CalendarWeekday index={index} className="size-9 text-xs font-medium text-soft max-md:size-11" />
            )}
          </CalendarWeekdays>
          <CalendarWeeks>
            {(cell) => (
              <CalendarDay
                value={cell.date}
                className="size-9 cursor-pointer rounded-lg text-center align-middle hover:bg-fill data-disabled:opacity-35 data-outside:text-soft data-range-end:bg-accent data-range-end:text-onink data-range-middle:rounded-none data-range-middle:bg-tint data-range-start:bg-accent data-range-start:text-onink data-today:font-semibold max-md:size-11"
              />
            )}
          </CalendarWeeks>
        </CalendarGrid>
      </DatePickerContent>
    </DatePicker>
  );
}
