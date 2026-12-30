'use client';

import { plural } from '@/convex/lib/describe';
import { namingIn, sizeWords } from '@/convex/lib/table';
import { joinWords } from '@/lib/words';
import { Button, IconButton } from '../ui/Button';
import { Checkbox } from '../ui/Choices';
import { Grid } from '../ui/Grid';
import { CloseIcon, PlusIcon } from '../ui/icons';
import { Hint } from '../ui/Message';
import { Section } from '../ui/Page';
import type { CurrentDraft } from './draft';

const FIRST_ROWS = 5;

export function DraftPreview({ draft }: { draft: CurrentDraft }) {
  const { table, leftOut, hasHeadings } = draft;
  const secret = draft.secret.filter((column) => leftOut.includes(column));
  const people = draft.people.filter((column) => !leftOut.includes(column));
  const more = table.rows.length - FIRST_ROWS;
  return (
    <Section
      title={sizeWords(table)}
      aside={
        <Button look="quiet" onClick={draft.drop}>
          Paste something else
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-3">
        <div>
          <Grid
            label="What you pasted"
            columns={table.columns}
            rows={table.rows.slice(0, FIRST_ROWS)}
            naming={namingIn(table)}
            headAside={(column) =>
              table.columns.length > 1 && (
                <IconButton label={`Leave out ${column}`} className="-mr-2" onClick={() => draft.keep(column, false)}>
                  <CloseIcon className="size-3.5" />
                </IconButton>
              )
            }
          />
          {more > 0 && <p className="mt-1.5 text-soft">And {plural(more, 'more row', 'more rows')}.</p>}
        </div>
        {leftOut.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-soft">Left out, so not stored:</span>
            {leftOut.map((column) => (
              <Button key={column} aria-label={`Put ${column} back`} onClick={() => draft.keep(column, true)}>
                {column}
                <PlusIcon className="size-3.5" />
              </Button>
            ))}
          </div>
        )}
        {secret.length > 0 && (
          <Hint>{joinWords(secret)} looked like passwords, keys or card numbers. Those don’t belong here.</Hint>
        )}
        {people.length > 0 && (
          <Hint>
            <span className="font-medium">{joinWords(people)}</span>{' '}
            {people.length === 1
              ? 'looks like it is about people. Leave it out if colleagues don’t need it.'
              : 'look like they are about people. Leave them out if colleagues don’t need them.'}
          </Hint>
        )}
        <label className="flex min-h-7 items-start gap-2.5 max-md:min-h-11">
          <Checkbox checked={hasHeadings} onChange={draft.setHeadings} />
          The first row holds the headings
        </label>
      </div>
    </Section>
  );
}
