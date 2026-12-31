'use client';

import { useQuery } from 'convex/react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { downloadCsv } from '@/lib/downloadCsv';
import { useNow } from '@/lib/useNow';
import { momentWords } from '@/lib/words';
import { TryIt } from '../tools/TryIt';
import type { ToolDetails } from '../tools/WhyChain';
import { Button } from '../ui/Button';
import { Grid } from '../ui/Grid';
import { LongList } from '../ui/LongList';
import { RowsLoading, Section } from '../ui/Page';
import { Empty } from '../ui/Rows';
import type { Editing, TableContent } from './EditRow';
import { EditRow } from './EditRow';
import { ReplaceTable } from './ReplaceTable';

const PAGE = 10;

type Row = TableContent['rows'][number];

export function TableView({ tool }: { tool: ToolDetails }) {
  const content = useQuery(api.tables.get, { toolId: tool.id });
  const now = useNow();
  const [isReplacing, setIsReplacing] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  if (content === undefined) return <RowsLoading />;
  if (content === null) return null;
  if (isReplacing) {
    return <ReplaceTable toolId={tool.id} name={tool.name} content={content} onClose={() => setIsReplacing(false)} />;
  }
  const { columns, naming, rows, pastedAt, pastedBy, changes, canEdit } = content;
  const since = changes > 0 ? ` ${plural(changes, 'change', 'changes')} since.` : '';
  const download = () => downloadCsv(`${tool.slug}.csv`, [columns, ...rows.map(({ cells }) => cells)]);
  return (
    <>
      <Section
        title={plural(rows.length, 'row', 'rows')}
        note={
          <>
            Pasted {momentWords(pastedAt, now)} by {pastedBy}.{since}
            {canEdit && (
              <>
                {' '}
                Everyone you{' '}
                <Link
                  href={`/tools/${tool.slug}?tab=people`}
                  className="font-medium text-ink underline decoration-edge underline-offset-3"
                >
                  open it for
                </Link>{' '}
                sees all of it. Choose a cell to change it.
              </>
            )}
          </>
        }
        aside={
          canEdit && (
            <div className="flex flex-wrap gap-2">
              {rows.length > 0 && <Button onClick={download}>Download</Button>}
              <Button onClick={() => setIsReplacing(true)}>Paste a newer version</Button>
            </div>
          )
        }
      >
        {rows.length === 0 ? (
          <Empty>There is nothing in it.</Empty>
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
                onChange={canEdit ? (at, column) => setEditing({ row: shown[at], column }) : undefined}
                cellNote={(at, index) => was(shown[at], index)}
              />
            )}
          </LongList>
        )}
        {canEdit && columns.length > 0 && (
          <Button className="mt-3" onClick={() => setEditing({ row: null, column: 0 })}>
            Add a row
          </Button>
        )}
      </Section>
      {editing && <EditRow toolId={tool.id} content={content} {...editing} onClose={() => setEditing(null)} />}
      {rows.length > 0 && (
        <TryIt tool={tool} examples={[`What does ${tool.name} say about ${rows[0].cells[naming]}?`]} />
      )}
    </>
  );
}

function was({ cells, pasted }: Row, index: number) {
  if (!pasted || pasted[index] === cells[index]) return null;
  return (
    <span data-changed="" className="block text-xs font-normal text-soft">
      was&nbsp;{pasted[index] || 'empty'}
    </span>
  );
}
