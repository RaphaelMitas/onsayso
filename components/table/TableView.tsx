'use client';

import { useQuery } from 'convex/react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { isNumber } from '@/convex/lib/table';
import { downloadCsv } from '@/lib/downloadCsv';
import { useNow } from '@/lib/useNow';
import { momentWords } from '@/lib/words';
import { TryIt } from '../tools/TryIt';
import type { ToolDetails } from '../tools/WhyChain';
import { Button } from '../ui/Button';
import { Grid } from '../ui/Grid';
import { LongList } from '../ui/LongList';
import { RowsLoading, Section } from '../ui/Page';
import { Empty, Tag } from '../ui/Rows';
import type { TableContent } from './ReplaceTable';
import { ReplaceTable } from './ReplaceTable';

const PAGE = 10;

type Row = TableContent['rows'][number];

const changesIn = ({ cells, pasted, isNew }: Row) =>
  isNew ? 1 : cells.filter((cell, index) => pasted && pasted[index] !== cell).length;

function examplesFor(tool: ToolDetails, { columns, naming, rows }: TableContent) {
  if (rows.length === 0) return [];
  const name = rows[0].cells[naming];
  const others = columns.filter((_, index) => index !== naming);
  const column = others.find((each) => rows.every(({ cells }) => isNumber(cells[columns.indexOf(each)]))) ?? others[0];
  const canChange =
    tool.level === 'change' && tool.actions.some((action) => action.enabled && action.level === 'change');
  return [
    `What does the ${tool.name} say about ${name}?`,
    ...(canChange && column ? [`Change the ${column} of ${name} in the ${tool.name}.`] : []),
  ];
}

export function TableView({ tool }: { tool: ToolDetails }) {
  const content = useQuery(api.tables.get, { toolId: tool.id });
  const now = useNow();
  const [isReplacing, setIsReplacing] = useState(false);
  if (content === undefined) return <RowsLoading />;
  if (content === null) return null;
  if (isReplacing) {
    return <ReplaceTable toolId={tool.id} name={tool.name} content={content} onClose={() => setIsReplacing(false)} />;
  }
  const { columns, naming, rows, pastedAt, pastedBy } = content;
  const changes = rows.reduce((total, row) => total + changesIn(row), 0);
  const since = changes > 0 ? ` ${plural(changes, 'change', 'changes')} since.` : '';
  const isRunner = tool.canManage && tool.level === 'change';
  const download = () => downloadCsv(`${tool.slug}.csv`, [columns, ...rows.map(({ cells }) => cells)]);
  return (
    <>
      <Section
        title={plural(rows.length, 'row', 'rows')}
        note={
          <>
            Pasted {momentWords(pastedAt, now)} by {pastedBy}.{since}
            {isRunner && (
              <>
                {' '}
                Everyone you{' '}
                <Link
                  href={`/tools/${tool.slug}?tab=people`}
                  className="font-medium text-ink underline decoration-edge underline-offset-3"
                >
                  open it for
                </Link>{' '}
                sees all of it.
              </>
            )}
          </>
        }
        aside={
          isRunner && (
            <div className="flex flex-wrap gap-2">
              {rows.length > 0 && <Button onClick={download}>Download</Button>}
              <Button onClick={() => setIsReplacing(true)}>Paste a newer version</Button>
            </div>
          )
        }
      >
        {rows.length === 0 ? (
          <Empty>The rows were deleted.</Empty>
        ) : (
          <LongList<Row>
            label="Pages of the table"
            search="Search the table"
            items={rows}
            size={PAGE}
            read={({ cells }) => cells.join(' ')}
          >
            {(shown) => (
              <Grid
                label={tool.name}
                columns={columns}
                naming={naming}
                rows={shown.map(({ cells }) => cells)}
                cellNote={(at, index) => <CellNote row={shown[at]} index={index} naming={naming} />}
              />
            )}
          </LongList>
        )}
      </Section>
      <TryIt tool={tool} examples={examplesFor(tool, content)} />
    </>
  );
}

function CellNote({ row: { cells, pasted, isNew }, index, naming }: { row: Row; index: number; naming: number }) {
  if (isNew) {
    return (
      index === naming && (
        <span data-changed="" className="ml-2">
          <Tag>New</Tag>
        </span>
      )
    );
  }
  if (!pasted || pasted[index] === cells[index]) return null;
  return (
    <span data-changed="" className="block text-xs font-normal text-soft">
      was&nbsp;{pasted[index] || 'empty'}
    </span>
  );
}
