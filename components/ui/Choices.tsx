'use client';

import { Checkbox as BaseCheckbox, CheckboxIndicator } from '@ui-sdk/react/checkbox';
import { Field, FieldError, FieldLabel } from '@ui-sdk/react/field';
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/react/radio';
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from '@ui-sdk/react/segmented-control';
import { Switch as BaseSwitch, SwitchThumb } from '@ui-sdk/react/switch';
import type { ReactNode } from 'react';
import { DoneIcon } from './icons';

const mark = 'transition-[opacity,scale] data-starting-style:scale-50 data-starting-style:opacity-0';

type Option<T> = { value: T; label: string; disabled?: boolean };

type SegmentedProps<T> = {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  describedBy?: string;
};

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
  describedBy,
}: SegmentedProps<T>) {
  return (
    <SegmentedControl<T>
      aria-label={label}
      aria-describedby={describedBy}
      value={value}
      onValueChange={(next) => next && onChange(next)}
      disabled={disabled}
      className="relative isolate flex w-fit max-w-full min-w-0 rounded-[9px] bg-fill p-0.75 max-sm:w-full"
    >
      <SegmentedControlIndicator className="absolute top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) -z-1 h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) rounded-md border border-edge bg-raised transition-[left,width] duration-200 not-data-visible:hidden data-[activation-direction=none]:transition-none" />
      {options.map((option) => (
        <SegmentedControlItem
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          className="flex min-h-7 items-center justify-center rounded-md border border-transparent px-2.5 py-0.5 text-center leading-tight font-medium text-soft transition-colors hover:text-ink focus-visible:outline-offset-1 data-checked:text-ink data-disabled:cursor-not-allowed data-disabled:opacity-45 data-disabled:hover:text-soft max-sm:min-h-10 max-sm:flex-auto max-sm:px-1.5 pointer-coarse:min-h-10"
        >
          {option.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}

type Choice<T> = { value: T; label: string; detail?: string; mark?: ReactNode; autoFocus?: boolean };

type ChoicesProps<T> = {
  legend: string;
  options: Choice<T>[];
  value: T | null;
  onChange: (value: T) => void;
  ifMissing?: string;
};

export function Choices<T extends string>({ legend, options, value, onChange, ifMissing }: ChoicesProps<T>) {
  return (
    <Field className="min-w-0">
      <FieldLabel className="mb-2 block font-semibold">{legend}</FieldLabel>
      <RadioGroup<T>
        value={value}
        required={ifMissing !== undefined}
        onValueChange={(next) => next && onChange(next)}
        className="divide-y divide-line overflow-hidden rounded-lg border border-edge data-invalid:border-no"
      >
        {options.map((option) => (
          <label
            key={option.value}
            className="flex min-h-11 items-center gap-3 px-3 py-2.5 transition-colors hover:bg-fill/60 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-accent has-data-checked:bg-tint"
          >
            <Radio
              value={option.value}
              autoFocus={option.autoFocus}
              className="grid size-4 flex-none place-items-center rounded-full border border-soft bg-raised outline-none data-checked:border-accent data-checked:bg-accent"
            >
              <RadioIndicator className={`size-1.5 rounded-full bg-onink ${mark}`} />
            </Radio>
            {option.mark}
            <span className="min-w-0">
              <span className="block font-medium">{option.label}</span>
              {option.detail && <span className="block text-soft">{option.detail}</span>}
            </span>
          </label>
        ))}
      </RadioGroup>
      {ifMissing && <FieldError className="mt-1.5 font-medium text-no">{ifMissing}</FieldError>}
    </Field>
  );
}

export function Tiles<T extends string>({ legend, options, value, onChange }: ChoicesProps<T>) {
  return (
    <Field className="min-w-0">
      <FieldLabel className="mb-2.5 block text-[15px] font-semibold">{legend}</FieldLabel>
      <RadioGroup<T>
        value={value}
        onValueChange={(next) => next && onChange(next)}
        className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
      >
        {options.map((option) => (
          <label
            key={option.value}
            className="min-w-0 rounded-xl border border-edge px-3.5 max-sm:last:odd:col-span-2 py-3 transition-colors hover:bg-fill/60 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent has-data-checked:border-accent has-data-checked:bg-tint has-data-checked:ring-1 has-data-checked:ring-accent"
          >
            <Radio value={option.value} className="sr-only" />
            <span className="block font-medium">{option.label}</span>
            {option.detail && <span className="block text-sm leading-tight text-soft">{option.detail}</span>}
          </label>
        ))}
      </RadioGroup>
    </Field>
  );
}

type CheckboxProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  describedBy?: string;
  disabled?: boolean;
};

export function Checkbox({ checked, onChange, describedBy, disabled }: CheckboxProps) {
  return (
    <BaseCheckbox
      checked={checked}
      disabled={disabled}
      onCheckedChange={(next) => onChange(next === true)}
      aria-describedby={describedBy}
      className="mt-0.5 grid size-4.5 flex-none place-items-center rounded border border-soft bg-raised text-onink data-checked:border-accent data-checked:bg-accent data-disabled:opacity-40"
    >
      <CheckboxIndicator className={mark}>
        <DoneIcon className="size-3.5 stroke-[2.5]" />
      </CheckboxIndicator>
    </BaseCheckbox>
  );
}

type SwitchProps = { label: string; checked: boolean; onChange: (checked: boolean) => void; pending?: boolean };

export function Switch({ label, checked, onChange, pending }: SwitchProps) {
  return (
    <span className="grid flex-none place-items-center max-md:size-11 pointer-coarse:size-11">
      <BaseSwitch
        aria-label={label}
        checked={checked}
        readOnly={pending}
        onCheckedChange={(next) => onChange(next)}
        className="relative h-5.5 w-9.5 rounded-full bg-edge p-0.5 transition-colors before:absolute before:-inset-x-1 before:-inset-y-3 data-checked:bg-accent data-readonly:cursor-progress data-readonly:opacity-60"
      >
        <SwitchThumb className="block size-4.5 rounded-full bg-raised transition-transform data-checked:translate-x-4" />
      </BaseSwitch>
    </span>
  );
}

type SettingProps = SwitchProps & { detail: ReactNode };

export function SwitchRow({ detail, ...props }: SettingProps) {
  return (
    <li className="flex items-center justify-between gap-6 py-3">
      <div>
        <div className="font-medium">{props.label}</div>
        <div className="max-w-prose text-soft">{detail}</div>
      </div>
      <Switch {...props} />
    </li>
  );
}
