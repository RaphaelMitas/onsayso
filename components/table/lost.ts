import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import type { Differences } from '@/convex/lib/table';

export type TableContent = NonNullable<FunctionReturnType<typeof api.tables.get>>;
type Row = Pick<TableContent['rows'][number], 'cells' | 'pasted' | 'isNew'>;
type Before = { columns: string[]; naming: number; rows: Row[] };

export const undoes = ({ columns, naming, rows }: Before, { name, column, to }: Differences['changed'][number]) =>
  rows.some(({ cells, pasted }) => cells[naming] === name && pasted?.[columns.indexOf(column)] === to);

export function countLost({ changed, gone }: Differences, before: Before) {
  const undone = changed.filter((change) => undoes(before, change));
  const dropped = before.rows.filter(
    ({ cells, pasted, isNew }) => (isNew || pasted) && gone.includes(cells[before.naming]),
  );
  return undone.length + dropped.length;
}
