import { Bar } from '../ui/Bar';
import { monthName, numberWords } from '../usage/words';

type MonthTrendProps = {
  title: string;
  months: { month: string; value: number | null }[];
  latest: string;
  total?: number;
};

export function MonthTrend({ title, months, latest, total = 0 }: MonthTrendProps) {
  const most = Math.max(total, ...months.map(({ value }) => value ?? 0));
  return (
    <div className="grid content-start gap-1">
      <h3 className="font-medium">{title}</h3>
      {months.map(({ month, value }) => {
        const name = month === latest ? `${monthName(month)} so far` : monthName(month);
        return value === null ? (
          <div key={month} className="flex min-h-6 items-center gap-2.5">
            <span className="w-32 flex-none text-soft">{name}</span>
            <span className="text-soft">Too few people</span>
          </div>
        ) : (
          <Bar
            key={month}
            label={name}
            labelClass="w-32 flex-none text-soft"
            valueClass="w-12"
            value={value}
            most={most}
            words={numberWords}
          />
        );
      })}
    </div>
  );
}
