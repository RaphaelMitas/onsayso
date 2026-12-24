import type { ReactNode } from 'react';
import { useId } from 'react';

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
  disabled = false,
  describedBy,
}: SegmentedProps<T>) {
  const name = useId();
  return (
    <fieldset
      disabled={disabled}
      aria-describedby={describedBy}
      className="flex w-fit max-w-full min-w-0 rounded-[9px] bg-fill p-0.75 max-sm:w-full"
    >
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="flex min-h-7 items-center justify-center rounded-md border border-transparent px-2.5 py-0.5 text-center leading-tight font-medium text-soft transition-colors hover:text-ink has-checked:border-edge has-checked:bg-raised has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-accent has-disabled:cursor-not-allowed has-disabled:opacity-45 has-disabled:hover:text-soft max-sm:min-h-10 max-sm:flex-auto max-sm:px-1.5 pointer-coarse:min-h-10"
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={option.value === value}
            disabled={option.disabled}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

type Choice<T> = { value: T; label: string; detail?: string; mark?: ReactNode; autoFocus?: boolean };

type ChoicesProps<T> = { legend: string; options: Choice<T>[]; value: T; onChange: (value: T) => void };

export function Choices<T extends string>({ legend, options, value, onChange }: ChoicesProps<T>) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-semibold">{legend}</legend>
      <div className="divide-y divide-line overflow-hidden rounded-lg border border-edge">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex min-h-11 items-center gap-3 px-3 py-2.5 transition-colors hover:bg-fill/60 has-checked:bg-tint has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-accent"
          >
            <input
              type="radio"
              name={name}
              autoFocus={option.autoFocus}
              className="size-4 flex-none accent-accent outline-none"
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            {option.mark}
            <span className="min-w-0">
              <span className="block font-medium">{option.label}</span>
              {option.detail && <span className="block text-soft">{option.detail}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type SwitchProps = { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean };

export function Switch({ label, checked, onChange, disabled }: SwitchProps) {
  return (
    <span className="relative inline-grid place-items-center max-md:size-11 pointer-coarse:size-11">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="peer h-5.5 w-9.5 cursor-pointer appearance-none rounded-full bg-edge transition-colors checked:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
      />
      <span className="pointer-events-none absolute left-1/2 size-4.5 -translate-x-[17px] rounded-full bg-raised transition-transform peer-checked:-translate-x-px" />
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
