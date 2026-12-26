'use client';

import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@ui-sdk/react/command';
import type { ReactNode } from 'react';
import { searchClass, SearchMark } from './Fields';
import { DoneIcon } from './icons';

type PickerOption = {
  key: string;
  mark: ReactNode;
  name: string;
  meta?: string;
  isPicked?: boolean;
  onPick: () => void;
};

type PickerProps = {
  label: string;
  text: string;
  onText: (text: string) => void;
  options: PickerOption[] | undefined;
  empty: string;
};

export function Picker({ label, text, onText, options, empty }: PickerProps) {
  return (
    <Command
      query={text}
      onQueryChange={(next) => onText(next)}
      filter={false}
      autoHighlight={text !== ''}
      status={options ? 'idle' : 'loading'}
      className="grid gap-2"
    >
      <div className="relative">
        <SearchMark />
        <CommandInput aria-label={label} placeholder={label} className={searchClass} />
      </div>
      <div className="h-72 overflow-hidden rounded-lg border border-line">
        {options && <CommandEmpty className="text-soft not-empty:p-3">{empty}</CommandEmpty>}
        <CommandList aria-label={label} className="max-h-full divide-y divide-line overflow-y-auto">
          {options?.map((option) => (
            <CommandItem
              key={option.key}
              value={option.key}
              label={option.name}
              onSelect={option.onPick}
              className="flex cursor-pointer items-center gap-3 px-3 py-2 data-highlighted:bg-fill"
            >
              {option.mark}
              <span className="min-w-0 flex-1">
                <span className="block font-medium wrap-anywhere">{option.name}</span>
                {option.meta && <span className="block text-soft">{option.meta}</span>}
              </span>
              {option.isPicked && (
                <>
                  <DoneIcon className="size-4.5" />
                  <span className="sr-only">Picked</span>
                </>
              )}
            </CommandItem>
          ))}
        </CommandList>
      </div>
    </Command>
  );
}
