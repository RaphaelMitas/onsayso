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
import { useViewer } from '../shell/viewer';
import { TryIt } from '../tools/TryIt';
import type { ToolDetails } from '../tools/WhyChain';
import { Button } from '../ui/Button';
import { Grid } from '../ui/Grid';
import { LongList } from '../ui/LongList';
import { RowsLoading, Section } from '../ui/Page';
import { Empty, Tag } from '../ui/Rows';
import type { Editing } from './EditRow';
import { EditRow } from './EditRow';
import type { TableContent } from './lost';
import { ReplaceTable } from './ReplaceTable';
import { WatchChange } from './WatchChange';

const PAGE = 10;

type Row = TableContent['rows'][number];

const changesIn = ({ cells, pasted, isNew }: Row) =>
  isNew ? 1 : cells.filter((cell, index) => pasted && pasted[index] !== cell).length;

const COUNTED = /price|cost|preis|kosten|amount|stock|qty|quantity|count|menge|anzahl|bestand|\bkm\b|mileage/i;

function nextChange({ columns, naming, rows }: TableContent) {
  const column = columns.findIndex(
    (heading, index) => COUNTED.test(heading) && rows.every(({ cells }) => isNumber(cells[index])),
  );
  if (column === -1 || rows.length === 0) return null;
  const { cells } = rows[0];
  const more = cells[column].replace(/\d+/, (digits) => String(Number(digits) + 1));
  return { row: cells[naming], column: columns[column], old_value: cells[column], new_value: more };
}

export function TableView({ tool }: { tool: ToolDetails }) {
  const content = useQuery(api.tables.get, { toolId: tool.id });
  const now = useNow();
  const { company } = useViewer();
  const [isReplacing, setIsReplacing] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  if (content === undefined) return <RowsLoading />;
  if (content === null) return null;
  if (isReplacing) {
    return <ReplaceTable toolId={tool.id} name={tool.name} content={content} onClose={() => setIsReplacing(false)} />;
  }
  const { columns, naming, rows, pastedAt, pastedBy } = content;
  const changes = rows.reduce((total, row) => total + changesIn(row), 0);
  const since = changes > 0 ? ` ${plural(changes, 'change', 'changes')} since.` : '';
  const isRunner = tool.canManage && tool.level === 'change';
  const canChange = tool.level === 'change' && tool.actions.some((each) => each.enabled && each.name === 'change_cell');
  const change = canChange ? nextChange(content) : null;
  const examples = [
    ...rows.slice(0, 1).map(({ cells }) => `What does ${tool.name} say about ${cells[naming]}?`),
    ...(change ? [`In ${tool.name}, change ${change.column} of ${change.row} to ${change.new_value}.`] : []),
  ];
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
                sees all of it. Click a cell to change it.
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
                onChange={isRunner ? (at, column) => setEditing({ row: shown[at], column }) : undefined}
                cellNote={(at, index) => <CellNote row={shown[at]} index={index} naming={naming} />}
              />
            )}
          </LongList>
        )}
        {isRunner && columns.length > 0 && (
          <Button className="mt-3" onClick={() => setEditing({ row: null, column: 0 })}>
            Add a row
          </Button>
        )}
      </Section>
      {editing && <EditRow toolId={tool.id} content={content} {...editing} onClose={() => setEditing(null)} />}
      {rows.length > 0 && (
        <TryIt
          tool={tool}
          examples={tool.examples.length > 0 ? tool.examples : examples}
          aside={company.isDemo && change && <WatchChange slug={tool.slug} change={change} />}
        />
      )}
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
