import type { ReactNode } from 'react';
import { isNumber } from '@/convex/lib/table';

type GridProps = {
  label: string;
  columns: string[];
  rows: string[][];
  naming: number;
  headAside?: (column: string) => ReactNode;
  cellNote?: (row: number, column: number) => ReactNode;
};

export function Grid({ label, columns, rows, naming, headAside, cellNote }: GridProps) {
  const isRight = columns.map((_, index) => rows.every((row) => !row[index] || isNumber(row[index])));
  const side = (index: number) => (isRight[index] ? 'text-right tabular-nums' : '');
  return (
    <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto rounded-lg border border-edge">
      <table className="w-full border-collapse text-left">
        <thead className="bg-fill text-soft">
          <tr>
            {columns.map((column, index) => (
              <th key={column} scope="col" className={`px-3 py-1.5 font-medium whitespace-nowrap ${side(index)}`}>
                <span className="inline-flex min-h-7 items-center gap-1">
                  {column}
                  {headAside?.(column)}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, at) => (
            <tr key={at} className="border-t border-line">
              {row.map((cell, index) => (
                <td
                  key={columns[index]}
                  className={`max-w-72 px-3 py-2 align-top wrap-break-word whitespace-pre-line has-data-changed:bg-tint ${side(index)} ${index === naming ? 'min-w-28 font-medium' : ''}`}
                >
                  {cell}
                  {cellNote?.(at, index)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
