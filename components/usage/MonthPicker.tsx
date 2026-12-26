import { monthBefore } from '@/convex/lib/months';
import { monthOf } from '@/convex/lib/usage';
import { monthWords } from '@/lib/words';
import { IconButton } from '../ui/Button';
import { BackIcon, NextIcon } from '../ui/icons';

export const currentMonth = () => monthOf(Date.now());

type MonthPickerProps = { month: string; latest: string; onChange: (month: string) => void };

export function MonthPicker({ month, latest, onChange }: MonthPickerProps) {
  return (
    <div role="group" aria-label="Month" className="flex items-center gap-1">
      <IconButton label="Previous month" onClick={() => onChange(monthBefore(month, 1))}>
        <BackIcon />
      </IconButton>
      <span aria-live="polite" className="min-w-32 text-center font-medium">
        {monthWords(month)}
      </span>
      <IconButton label="Next month" disabled={month >= latest} onClick={() => onChange(monthBefore(month, -1))}>
        <NextIcon />
      </IconButton>
    </div>
  );
}
