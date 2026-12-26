'use client';

import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { ChangeList } from '../activity/ChangeList';
import { ToolSearch } from '../activity/ToolSearch';
import { RowsLoading, Section } from '../ui/Page';
import { Empty } from '../ui/Rows';
import type { ToolDetails } from './WhyChain';

export function HistoryTab({ tool }: { tool: ToolDetails }) {
  const events = useQuery(api.tools.history, { toolId: tool.id });
  if (!events) return <RowsLoading />;
  return (
    <>
      <ToolSearch tool={tool} />
      <Section title="History" note="Requests, decisions and changes to this tool. Not what people did with it.">
        {events.length === 0 ? <Empty>Nothing has changed yet.</Empty> : <ChangeList changes={events} />}
      </Section>
    </>
  );
}
