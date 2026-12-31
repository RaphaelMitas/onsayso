import type { Table } from '@/convex/lib/table';
import { namingIn } from '@/convex/lib/table';

function named({ columns, rows }: Table, naming: number) {
  const seen = new Map<string, number>();
  return new Map(
    rows.map((row) => {
      const name = row[naming];
      const nth = (seen.get(name) ?? 0) + 1;
      seen.set(name, nth);
      return [
        JSON.stringify([name, nth]),
        { name, cells: new Map(columns.map((column, index) => [column, row[index]])) },
      ];
    }),
  );
}

export function differences(before: Table & { naming: number }, after: Table) {
  const naming = after.columns.indexOf(before.columns[before.naming]);
  const old = named(before, before.naming);
  const next = named(after, naming === -1 ? namingIn(after) : naming);
  const shared = after.columns.filter((column) => before.columns.includes(column));
  const namesOf = (rows: typeof old, isSo: (key: string) => boolean) =>
    [...rows].flatMap(([key, { name }]) => (isSo(key) ? [name] : []));
  const isChanged = (key: string) =>
    old.has(key) && shared.some((column) => old.get(key)?.cells.get(column) !== next.get(key)?.cells.get(column));
  return [
    { label: 'Rows that change', names: namesOf(next, isChanged) },
    { label: 'New rows', names: namesOf(next, (key) => !old.has(key)) },
    { label: 'Rows that go', names: namesOf(old, (key) => !next.has(key)) },
    { label: 'New columns', names: after.columns.filter((column) => !shared.includes(column)) },
    { label: 'Columns that go', names: before.columns.filter((column) => !shared.includes(column)) },
  ].filter(({ names }) => names.length > 0);
}
