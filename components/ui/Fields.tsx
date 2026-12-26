'use client';

import { Field, FieldDescription, FieldError, FieldLabel } from '@ui-sdk/react/field';
import { Input, InputClear, InputGroup } from '@ui-sdk/react/input';
import {
  Select as BaseSelect,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import { Textarea } from '@ui-sdk/react/textarea';
import type { ComponentProps, ReactNode } from 'react';
import { ChevronIcon, CloseIcon, DoneIcon, SearchIcon } from './icons';

const control =
  'rounded-lg border border-edge bg-raised py-1.5 text-ink max-md:text-base transition-colors hover:border-soft focus-visible:outline-offset-0 data-disabled:opacity-50 data-invalid:border-no';
const height = 'min-h-9 max-md:min-h-11 pointer-coarse:min-h-11';
export const searchClass = `w-full px-9 ${control} ${height} [&::-webkit-search-cancel-button]:hidden`;

type LabelProps = { label: string; hint?: ReactNode };

function Labelled({ label, hint, children }: LabelProps & { children: ReactNode }) {
  return (
    <Field className="grid gap-1.5">
      <FieldLabel className="font-medium">{label}</FieldLabel>
      {children}
      <FieldError className="font-medium text-no" />
      {hint && <FieldDescription className="text-soft">{hint}</FieldDescription>}
    </Field>
  );
}

export function TextField({ label, hint, ...props }: LabelProps & ComponentProps<typeof Input>) {
  return (
    <Labelled label={label} hint={hint}>
      <Input className={`w-full px-3 ${control} ${height}`} {...props} />
    </Labelled>
  );
}

export function TextArea({ label, hint, ...props }: LabelProps & ComponentProps<typeof Textarea>) {
  return (
    <Labelled label={label} hint={hint}>
      <Textarea rows={3} className={`w-full px-3 ${control}`} {...props} />
    </Labelled>
  );
}

export function SearchField({ label, ...props }: { label: string } & ComponentProps<typeof Input>) {
  return (
    <InputGroup className="relative">
      <SearchMark />
      <Input
        type="search"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        className={searchClass}
        {...props}
      />
      <InputClear
        aria-label="Clear search"
        className="absolute inset-y-0 right-0 grid w-9 place-items-center rounded-lg text-soft hover:text-ink"
      >
        <CloseIcon className="size-4" />
      </InputClear>
    </InputGroup>
  );
}

export function SearchMark() {
  return <SearchIcon className="pointer-events-none absolute inset-y-0 left-3 my-auto size-4 text-soft" />;
}

type SelectProps<T> = {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  pending?: boolean;
};

export function Select<T extends string>({ label, value, options, onChange, pending }: SelectProps<T>) {
  return (
    <BaseSelect<T>
      items={options}
      value={value}
      onValueChange={(next) => next && onChange(next)}
      readOnly={pending}
      presentation="auto"
    >
      <SelectTrigger
        aria-label={label}
        className={`${control} ${height} inline-flex max-w-full items-center data-readonly:cursor-progress data-readonly:opacity-60 gap-2 pr-2.5 pl-3 text-left font-medium`}
      >
        <SelectValue className="truncate" />
        <ChevronIcon className="size-3.5 text-soft transition-transform in-data-open:rotate-180" />
      </SelectTrigger>
      <SelectContent
        aria-label={label}
        align="start"
        sideOffset={4}
        className="overflow-y-auto rounded-lg border border-edge bg-raised p-1 text-ink shadow-lg outline-none data-[presentation=popover]:max-h-(--available-height) data-[presentation=popover]:min-w-(--anchor-width) data-[presentation=popover]:origin-(--transform-origin) data-[presentation=popover]:transition-[opacity,scale] data-[presentation=popover]:duration-150 data-[presentation=popover]:data-ending-style:opacity-0 data-[presentation=popover]:data-starting-style:scale-97 data-[presentation=popover]:data-starting-style:opacity-0 data-[presentation=sheet]:w-full data-[presentation=sheet]:rounded-b-none data-[presentation=sheet]:p-3 data-[presentation=sheet]:pb-8"
      >
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            className="flex min-h-8.5 cursor-pointer items-center justify-between gap-4 rounded-md px-2.5 font-medium outline-none data-highlighted:bg-fill max-md:min-h-11 pointer-coarse:min-h-11"
          >
            {option.label}
            <SelectItemIndicator>
              <DoneIcon className="size-4" />
            </SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </BaseSelect>
  );
}
