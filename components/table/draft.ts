import { useState } from 'react';
import type { Table } from '@/convex/lib/table';
import { careFor, readTable } from '@/convex/lib/table';

type Draft = { text: string; withHeadings?: boolean; kept: Record<string, boolean> };

function without({ columns, rows }: Table, leftOut: string[]): Table {
  const isKept = columns.map((column) => !leftOut.includes(column));
  return {
    columns: columns.filter((_, index) => isKept[index]),
    rows: rows.map((row) => row.filter((_, index) => isKept[index])),
  };
}

function read({ text, withHeadings, kept }: Draft) {
  const { hasHeadings, ...all } = readTable(text, withHeadings);
  const care = careFor(all);
  const leftOut = all.columns.filter((column, index) => !(kept[column] ?? care[index] !== 'secret'));
  const about = (kind: 'secret' | 'people') => all.columns.filter((_, index) => care[index] === kind);
  return { hasHeadings, leftOut, table: without(all, leftOut), secret: about('secret'), people: about('people') };
}

export function useDraft() {
  const [state, setState] = useState<{ draft: Draft; result: ReturnType<typeof read> } | null>(null);
  const set = (draft: Draft) => setState({ draft, result: read(draft) });
  if (!state) return { start: (text: string) => set({ text, kept: {} }), current: null };
  const { draft, result } = state;
  return {
    start: (text: string) => set({ text, kept: {} }),
    current: {
      ...result,
      keep: (column: string, isKept: boolean) => set({ ...draft, kept: { ...draft.kept, [column]: isKept } }),
      setHeadings: (withHeadings: boolean) => set({ text: draft.text, withHeadings, kept: {} }),
      drop: () => setState(null),
    },
  };
}

export type CurrentDraft = NonNullable<ReturnType<typeof useDraft>['current']>;
