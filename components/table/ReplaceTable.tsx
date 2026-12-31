'use client';

import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { plural } from '@/convex/lib/describe';
import { tableProblem } from '@/convex/lib/table';
import { useRun } from '@/lib/useRun';
import { joinWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { Paged } from '../ui/LongList';
import { Hint, Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';
import { differences } from './differences';
import { DraftPreview } from './DraftPreview';
import { useDraft } from './draft';
import type { TableContent } from './EditRow';
import { PasteBox } from './PasteBox';

const SHOWN = 8;

type ReplaceTableProps = { toolId: Id<'tools'>; name: string; content: TableContent; onClose: () => void };

export function ReplaceTable({ toolId, name, content, onClose }: ReplaceTableProps) {
  const replace = useMutation(api.tables.replace);
  const { run, pending, problem } = useRun();
  const { start, current } = useDraft(content.columns);
  const others = (useQuery(api.tools.whoCanUse, { toolId })?.total ?? 1) - 1;
  const cancel = <Button onClick={onClose}>Cancel</Button>;

  if (!current) {
    return (
      <Section
        title={`Paste a newer version of ${name}`}
        note="You see what changes before anything is replaced."
        aside={cancel}
      >
        <PasteBox onRead={start} />
      </Section>
    );
  }

  const { columns, naming, pastedAt, changes } = content;
  const found = differences({ columns, naming, rows: content.rows.map(({ cells }) => cells) }, current.table);
  const isSame = Object.values(found).every((each) => each.length === 0);
  const wrong = tableProblem(current.table);
  const save = () =>
    void run(async () => {
      await replace({ toolId, seen: { pastedAt, changes }, ...current.table });
      notify(`${name} is up to date`);
      onClose();
    });

  return (
    <div className="grid grid-cols-1 gap-7">
      <DraftPreview draft={current} />
      <Section title="What changes" note={isSame && 'Nothing. The table already says this.'}>
        <div className="grid grid-cols-1 gap-3">
          {changes > 0 && (
            <Hint>
              This table was changed {plural(changes, 'time', 'times')} here since it was pasted. Check below that your
              version has it.
            </Hint>
          )}
          {found.newColumns.length > 0 && (
            <Hint>
              <span className="font-medium">New: {joinWords(found.newColumns)}.</span>
              {others > 0 &&
                ` ${plural(others, 'other person has', 'other people have')} this table and will see it too.`}
            </Hint>
          )}
          {found.goneColumns.length > 0 && <p>No longer there: {joinWords(found.goneColumns)}</p>}
          {found.changed.length > 0 && <p>{plural(found.changed.length, 'cell changes', 'cells change')}:</p>}
          {found.changed.length > 0 && (
            <Paged label="Pages of changes" items={found.changed} size={SHOWN}>
              {(shown) => (
                <ul className="divide-y divide-line border-y border-line">
                  {shown.map((each, index) => (
                    <li key={index} className="py-2 wrap-anywhere">
                      <span className="font-medium">{each.name}</span>, {each.column}:{' '}
                      <s className="text-soft">{each.from || 'empty'}</s> {each.to || 'empty'}
                    </li>
                  ))}
                </ul>
              )}
            </Paged>
          )}
          {found.added.length > 0 && (
            <p className="line-clamp-3">
              {plural(found.added.length, 'new row', 'new rows')}: {joinWords(found.added)}
            </p>
          )}
          {found.gone.length > 0 && (
            <p className="line-clamp-3">
              {plural(found.gone.length, 'row', 'rows')} gone: {joinWords(found.gone)}
            </p>
          )}
        </div>
      </Section>
      <Problem>{wrong ?? problem}</Problem>
      <div className="flex flex-wrap gap-2">
        <Button look="primary" pending={pending} disabled={isSame || wrong !== null} onClick={save}>
          Replace the table
        </Button>
        {cancel}
      </div>
    </div>
  );
}
