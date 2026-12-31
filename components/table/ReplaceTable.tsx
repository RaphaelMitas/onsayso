'use client';

import { useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { plural } from '@/convex/lib/describe';
import { tableProblem } from '@/convex/lib/table';
import { useRun } from '@/lib/useRun';
import { joinWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { Hint, Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';
import { differences } from './differences';
import { DraftPreview } from './DraftPreview';
import { useDraft } from './draft';
import type { TableContent } from './EditRow';
import { PasteBox } from './PasteBox';

type ReplaceTableProps = { toolId: Id<'tools'>; name: string; content: TableContent; onClose: () => void };

export function ReplaceTable({ toolId, name, content, onClose }: ReplaceTableProps) {
  const replace = useMutation(api.tables.replace);
  const { run, pending, problem } = useRun();
  const { start, current } = useDraft(content.columns);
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
  const isSame = found.length === 0;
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
              This table was changed {plural(changes, 'time', 'times')} here since it was pasted. Your version replaces
              that too.
            </Hint>
          )}
          {found.map(({ label, names }) => (
            <p key={label} className="line-clamp-3">
              <span className="font-medium">
                {label} ({names.length}):
              </span>{' '}
              {joinWords(names)}
            </p>
          ))}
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
