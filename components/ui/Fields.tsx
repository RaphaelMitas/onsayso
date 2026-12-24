import type { ComponentProps, ReactNode } from 'react';
import { useId } from 'react';
import { ChevronIcon, SearchIcon } from './icons';

const control =
  'rounded-lg border border-edge bg-raised py-1.5 text-ink max-md:text-base transition-colors hover:border-soft focus-visible:outline-offset-0 disabled:opacity-50';
const height = 'min-h-9 max-md:min-h-11 pointer-coarse:min-h-11';

type FieldProps = { label: string; hint?: ReactNode };

function Field({ label, hint, id, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-soft">
          {hint}
        </p>
      )}
    </div>
  );
}

export function TextField({ label, hint, ...props }: FieldProps & ComponentProps<'input'>) {
  const id = useId();
  return (
    <Field label={label} hint={hint} id={id}>
      <input
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={`w-full px-3 ${control} ${height}`}
        {...props}
      />
    </Field>
  );
}

export function TextArea({ label, hint, ...props }: FieldProps & ComponentProps<'textarea'>) {
  const id = useId();
  return (
    <Field label={label} hint={hint} id={id}>
      <textarea
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        rows={3}
        className={`w-full px-3 ${control}`}
        {...props}
      />
    </Field>
  );
}

export function SearchField({ label, ...props }: { label: string } & ComponentProps<'input'>) {
  return (
    <div className="relative">
      <SearchIcon className="pointer-events-none absolute inset-y-0 left-3 my-auto size-4 text-soft" />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        className={`w-full pr-3 pl-9 ${control} ${height}`}
        {...props}
      />
    </div>
  );
}

type SelectProps<T> = {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
};

export function Select<T extends string>({ label, value, options, onChange, disabled }: SelectProps<T>) {
  return (
    <span className="relative inline-flex max-w-full items-center">
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          const picked = options.find((option) => option.value === event.target.value);
          if (picked) onChange(picked.value);
        }}
        className={`${control} ${height} max-w-full appearance-none pr-8 pl-3 font-medium`}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronIcon className="pointer-events-none absolute right-2.5 size-3.5 text-soft" />
    </span>
  );
}
