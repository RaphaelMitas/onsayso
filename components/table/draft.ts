import { useState } from 'react';
import type { Table } from '@/convex/lib/table';
import { readTable } from '@/convex/lib/table';
import { careFor } from './care';

type Draft = { text: string; headingRow?: number | null; known: string[]; kept: Record<string, boolean> };

function without({ columns, rows }: Table, isKept: boolean[]): Table {
  return {
    columns: columns.filter((_, index) => isKept[index]),
    rows: rows.map((row) => row.filter((_, index) => isKept[index])),
  };
}

function read({ text, headingRow: wanted, known, kept }: Draft) {
  const { lines, headingRow, ...all } = readTable(text, wanted);
  const care = careFor(all);
  const isKept = all.columns.map((column, index) => kept[column] ?? (known.includes(column) || care[index] === null));
  const columns = all.columns.map((name, index) => ({ name, looksLike: care[index], isKept: isKept[index] }));
  return {
    lines,
    headingRow,
    table: without(all, isKept),
    leftOut: columns.filter((column) => !column.isKept),
    risky: columns.filter((column) => column.isKept && column.looksLike !== null),
  };
}

export function useDraft(known: string[] = []) {
  const [state, setState] = useState<{ draft: Draft; result: ReturnType<typeof read> } | null>(null);
  const set = (draft: Draft) => {
    const result = read(draft);
    setState({ draft, result });
    return result;
  };
  const start = (text: string) => set({ text, known, kept: {} });
  if (!state) return { start, current: null };
  const { draft, result } = state;
  return {
    start,
    current: {
      ...result,
      keep: (column: string, isKept: boolean) => set({ ...draft, kept: { ...draft.kept, [column]: isKept } }),
      setHeadingRow: (headingRow: number | null) => set({ ...draft, headingRow, kept: {} }),
      drop: () => setState(null),
    },
  };
}

export type CurrentDraft = NonNullable<ReturnType<typeof useDraft>['current']>;
