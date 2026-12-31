import { Button } from '@ui-sdk/react/button';
import type { ReactNode } from 'react';
import { isNumber } from '@/convex/lib/table';

type GridProps = {
  label: string;
  columns: string[];
  rows: string[][];
  naming: number;
  headAside?: (column: string) => ReactNode;
  cellNote?: (row: number, column: number) => ReactNode;
  onChange?: (row: number, column: number) => void;
};

export function Grid({ label, columns, rows, naming, headAside, cellNote, onChange }: GridProps) {
  const isRight = columns.map((_, index) => rows.every((row) => !row[index] || isNumber(row[index])));
  const side = (index: number) =>
    isRight[index] ? 'text-right whitespace-nowrap tabular-nums' : 'whitespace-pre-line';
  return (
    <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto rounded-lg border border-edge">
      <table className="w-full border-collapse text-left">
        <thead className="bg-fill text-soft">
          <tr>
            {columns.map((column, index) => (
              <th key={column} scope="col" className={`px-3 py-1.5 font-medium ${side(index)}`}>
                <span className="inline-flex whitespace-nowrap min-h-7 items-center gap-1">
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
                  className={`max-w-72 px-3 py-2 align-top wrap-break-word has-data-changed:bg-tint ${side(index)} ${index === naming ? 'min-w-28 font-medium' : ''}`}
                >
                  {onChange ? (
                    <Button
                      aria-label={`Change ${columns[index]} of ${row[naming]}: ${cell || 'empty'}`}
                      tabIndex={index === naming ? undefined : -1}
                      onClick={() => onChange(at, index)}
                      className="-mx-1.5 -my-1 min-h-7 min-w-[calc(100%+0.75rem)] cursor-text rounded-md px-1.5 py-1 text-[length:inherit] [text-align:inherit] [white-space:inherit] hover:bg-fill hover:ring-1 hover:ring-edge"
                    >
                      {cell}
                    </Button>
                  ) : (
                    cell
                  )}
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
