'use client';

import { plural } from '@/convex/lib/describe';
import { namingIn, sizeWords } from '@/convex/lib/table';
import { joinWords } from '@/lib/words';
import { Button, IconButton } from '../ui/Button';
import { Select } from '../ui/Fields';
import { Grid } from '../ui/Grid';
import { CloseIcon } from '../ui/icons';
import { Hint } from '../ui/Message';
import { Section } from '../ui/Page';
import type { CurrentDraft } from './draft';

const FIRST_ROWS = 5;
const NONE = 'none';

export function DraftPreview({ draft }: { draft: CurrentDraft }) {
  const { table, leftOut, risky, lines, headingRow } = draft;
  const more = table.rows.length - FIRST_ROWS;
  return (
    <Section title={sizeWords(table)} aside={<Button onClick={draft.drop}>Paste something else</Button>}>
      <div className="grid grid-cols-1 gap-3">
        {leftOut.length > 0 && (
          <Hint>
            <p className="font-medium">Left out. These columns are not sent or stored.</p>
            <ul>
              {leftOut.map(({ name, looksLike }) => (
                <li key={name} className="flex flex-wrap items-center justify-between gap-x-4">
                  <span className="min-w-0 wrap-anywhere">
                    <span className="font-medium">{name}</span>
                    {looksLike && ` looks like ${looksLike}`}
                  </span>
                  <Button
                    look="quiet"
                    className="-mx-3"
                    aria-label={`Put ${name} back`}
                    onClick={() => draft.keep(name, true)}
                  >
                    Put it back
                  </Button>
                </li>
              ))}
            </ul>
          </Hint>
        )}
        {risky.length > 0 && (
          <Hint>
            Everyone you open this for will see{' '}
            {joinWords(risky.map(({ name, looksLike }) => `${name}, which looks like ${looksLike}`))}.
          </Hint>
        )}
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
          <p className="mt-1.5 text-soft">
            {more > 0 && `And ${plural(more, 'more row', 'more rows')}. `}
            Only some personal data can be noticed here, so look for yourself too.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span>The headings are in</span>
          <Select
            label="Where the headings are"
            value={String(headingRow ?? NONE)}
            onChange={(row) => draft.setHeadingRow(row === NONE ? null : Number(row))}
            options={[
              ...lines.map((line, index) => ({
                value: String(index),
                label: `Row ${index + 1}: ${line.slice(0, 60)}`,
              })),
              { value: NONE, label: 'No row, there are none' },
            ]}
          />
        </div>
      </div>
    </Section>
  );
}
