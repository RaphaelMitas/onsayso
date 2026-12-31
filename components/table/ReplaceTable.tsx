'use client';

import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { plural } from '@/convex/lib/describe';
import { differences, differenceWords, tableProblem } from '@/convex/lib/table';
import { useRun } from '@/lib/useRun';
import { joinWords, upperFirst } from '@/lib/words';
import { Button } from '../ui/Button';
import { Paged } from '../ui/LongList';
import { Hint, Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';
import { Tag } from '../ui/Rows';
import { DraftPreview } from './DraftPreview';
import { useDraft } from './draft';
import type { TableContent } from './lost';
import { countLost, undoes } from './lost';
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

  const { columns, naming, version } = content;
  const found = differences({ columns, naming, rows: content.rows.map(({ cells }) => cells) }, current.table);
  const words = differenceWords(found);
  const lost = countLost(found, content);
  const wrong = tableProblem(current.table);
  const save = () =>
    void run(async () => {
      await replace({ toolId, seen: version, ...current.table });
      notify(`${name} is up to date`);
      onClose();
    });

  return (
    <div className="grid grid-cols-1 gap-7">
      <DraftPreview draft={current} />
      <Section title="What changes" note={words ? `${upperFirst(words)}.` : 'Nothing. The table already says this.'}>
        <div className="grid grid-cols-1 gap-3">
          {lost > 0 && (
            <Hint>
              <span className="font-medium">{plural(lost, 'change', 'changes')} made here would be lost.</span> Your new
              version does not have {lost === 1 ? 'it' : 'them'}. Cancel and download the table if you want to keep{' '}
              {lost === 1 ? 'it' : 'them'}.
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
          {found.changed.length > 0 && (
            <Paged label="Pages of changes" items={found.changed} size={SHOWN}>
              {(shown) => (
                <ul className="divide-y divide-line border-y border-line">
                  {shown.map((each) => (
                    <li key={`${each.name} ${each.column}`} className="py-2 wrap-anywhere">
                      <span className="font-medium">{each.name}</span>, {each.column}:{' '}
                      <s className="text-soft">{each.from || 'empty'}</s> {each.to || 'empty'}{' '}
                      {undoes(content, each) && <Tag>Undoes a change made here</Tag>}
                    </li>
                  ))}
                </ul>
              )}
            </Paged>
          )}
          {found.added.length > 0 && <p className="line-clamp-3">New rows: {joinWords(found.added)}</p>}
          {found.gone.length > 0 && <p className="line-clamp-3">Rows gone: {joinWords(found.gone)}</p>}
        </div>
      </Section>
      <Problem>{wrong ?? problem}</Problem>
      <div className="flex flex-wrap gap-2">
        <Button look="primary" pending={pending} disabled={!words || wrong !== null} onClick={save}>
          Replace the table
        </Button>
        {cancel}
      </div>
    </div>
  );
}
