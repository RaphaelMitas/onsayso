'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Level } from '@/convex/lib/access';
import type { AccessChange } from '../access/ReviewChanges';
import { ReviewChanges } from '../access/ReviewChanges';
import { Segmented } from '../ui/Choices';
import { LongList } from '../ui/LongList';
import { ToolMark } from '../ui/marks';
import { RowsLoading } from '../ui/Page';
import { Empty, Row, Rows } from '../ui/Rows';

const everyone = { type: 'everyone' as const };

export function EveryoneTools() {
  const sheet = useQuery(api.access.sheet, { subject: everyone });
  const [changes, setChanges] = useState<AccessChange[]>([]);
  const close = () => setChanges([]);
  if (!sheet) return <RowsLoading />;
  if (sheet.tools.length === 0) return <Empty>There are no tools yet. You can add them later.</Empty>;
  return (
    <>
      <LongList label="Pages of tools" search="Search tools" items={sheet.tools} read={({ name }) => name}>
        {(shown) => (
          <Rows>
            {shown.map(({ toolId: id, slug, name, owner, allowGroups, level }) => (
              <Row
                key={id}
                mark={<ToolMark slug={slug} name={name} />}
                title={name}
                meta={allowGroups ? `${owner} runs it` : 'Can’t be opened for groups or everyone'}
                stacked
                aside={
                  <Segmented<Level | 'ask'>
                    label={`${name} for everyone`}
                    value={(changes.find(({ tool }) => tool.id === id) ?? { level }).level ?? 'ask'}
                    disabled={!allowGroups}
                    onChange={(next) =>
                      setChanges([
                        {
                          tool: { id, slug, name },
                          subject: everyone,
                          subjectName: 'Everyone',
                          level: next === 'ask' ? null : next,
                        },
                      ])
                    }
                    options={[
                      { value: 'ask', label: 'People ask' },
                      { value: 'look', label: 'Look up' },
                      { value: 'change', label: 'Look up and change' },
                    ]}
                  />
                }
              />
            ))}
          </Rows>
        )}
      </LongList>
      {changes.length > 0 && <ReviewChanges changes={changes} onSaved={close} onClose={close} />}
    </>
  );
}
