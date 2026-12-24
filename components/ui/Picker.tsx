import type { ReactNode } from 'react';
import { SearchField } from './Fields';

type PickerOption = { key: string; mark: ReactNode; name: string; meta?: string; onPick: () => void };

type PickerProps = {
  label: string;
  text: string;
  onText: (text: string) => void;
  options: PickerOption[] | undefined;
  empty: string;
};

export function Picker({ label, text, onText, options, empty }: PickerProps) {
  return (
    <div className="grid gap-2">
      <SearchField label={label} value={text} onChange={(event) => onText(event.target.value)} />
      <div className="h-72 overflow-y-auto rounded-lg border border-line" aria-live="polite">
        {options?.length === 0 && <p className="p-3 text-soft">{empty}</p>}
        <ul className="divide-y divide-line">
          {options?.map((option) => (
            <li key={option.key}>
              <button
                type="button"
                onClick={option.onPick}
                className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-fill focus-visible:-outline-offset-2"
              >
                {option.mark}
                <span className="min-w-0">
                  <span className="block font-medium wrap-anywhere">{option.name}</span>
                  {option.meta && <span className="block text-soft">{option.meta}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
