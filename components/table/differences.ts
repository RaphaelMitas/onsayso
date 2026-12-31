import type { Table } from '@/convex/lib/table';
import { namingIn } from '@/convex/lib/table';

function named({ rows }: Table, naming: number) {
  const seen = new Map<string, number>();
  return new Map(
    rows.map((row) => {
      const name = row[naming];
      const nth = (seen.get(name) ?? 0) + 1;
      seen.set(name, nth);
      return [JSON.stringify([name, nth]), { name, row }];
    }),
  );
}

export function differences(before: Table & { naming: number }, after: Table) {
  const naming = after.columns.indexOf(before.columns[before.naming]);
  const old = named(before, before.naming);
  const next = named(after, naming === -1 ? namingIn(after) : naming);
  const shared = after.columns.filter((column) => before.columns.includes(column));
  return {
    changed: [...next].flatMap(([key, { name, row }]) => {
      const known = old.get(key);
      if (!known) return [];
      return shared.flatMap((column) => {
        const from = known.row[before.columns.indexOf(column)];
        const to = row[after.columns.indexOf(column)];
        return from === to ? [] : [{ name, column, from, to }];
      });
    }),
    added: [...next].filter(([key]) => !old.has(key)).map(([, { name }]) => name),
    gone: [...old].filter(([key]) => !next.has(key)).map(([, { name }]) => name),
    newColumns: after.columns.filter((column) => !shared.includes(column)),
    goneColumns: before.columns.filter((column) => !shared.includes(column)),
  };
}
