import { monthWords } from '@/lib/words';
import { IconButton } from '../ui/Button';
import { BackIcon, NextIcon } from '../ui/icons';

const monthOf = (date: Date) => date.toISOString().slice(0, 7);

export const currentMonth = () => monthOf(new Date());

function shifted(month: string, by: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + by);
  return monthOf(date);
}

type MonthPickerProps = { month: string; latest: string; onChange: (month: string) => void };

export function MonthPicker({ month, latest, onChange }: MonthPickerProps) {
  return (
    <div role="group" aria-label="Month" className="flex items-center gap-1">
      <IconButton label="Previous month" onClick={() => onChange(shifted(month, -1))}>
        <BackIcon />
      </IconButton>
      <span aria-live="polite" className="min-w-32 text-center font-medium">
        {monthWords(month)}
      </span>
      <IconButton
        label="Next month"
        disabled={month >= latest}
        className="disabled:opacity-30"
        onClick={() => onChange(shifted(month, 1))}
      >
        <NextIcon />
      </IconButton>
    </div>
  );
}
