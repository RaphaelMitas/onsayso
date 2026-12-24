'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '@/convex/_generated/api';
import type { Level } from '@/convex/lib/access';
import { useRun } from '@/lib/useRun';
import { Segmented } from '../ui/Choices';
import { ToolMark } from '../ui/marks';
import { Problem } from '../ui/Message';
import { RowsLoading } from '../ui/Page';
import { Empty, Row, Rows } from '../ui/Rows';

type SheetTool = FunctionReturnType<typeof api.access.sheet>['tools'][number];
type Setting = Level | 'ask';

const everyone = { type: 'everyone' as const };

export function EveryoneTools() {
  const sheet = useQuery(api.access.sheet, { subject: everyone });
  if (!sheet) return <RowsLoading />;
  if (sheet.tools.length === 0) return <Empty>There are no tools yet. You can add them later.</Empty>;
  return (
    <Rows>
      {sheet.tools.map((tool) => (
        <EveryoneTool key={tool.toolId} tool={tool} />
      ))}
    </Rows>
  );
}

function EveryoneTool({ tool }: { tool: SheetTool }) {
  const setGrant = useMutation(api.grants.set);
  const { run, pending, problem } = useRun();
  return (
    <Row
      mark={<ToolMark slug={tool.slug} name={tool.name} />}
      title={tool.name}
      meta={tool.allowGroups ? `${tool.owner} runs it` : 'Only for one person at a time'}
      stacked
      aside={
        <Segmented<Setting>
          label={`${tool.name} for everyone`}
          value={tool.level ?? 'ask'}
          disabled={pending || !tool.allowGroups}
          onChange={(setting) =>
            void run(async () => {
              await setGrant({ toolId: tool.toolId, subject: everyone, level: setting === 'ask' ? null : setting });
            })
          }
          options={[
            { value: 'ask', label: 'People ask' },
            { value: 'look', label: 'Look up' },
            { value: 'change', label: 'Look up and change' },
          ]}
        />
      }
    >
      <Problem>{problem}</Problem>
    </Row>
  );
}
