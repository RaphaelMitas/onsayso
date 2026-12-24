'use client';

import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useNow } from '@/lib/useNow';
import { momentWords } from '@/lib/words';
import { RowsLoading, Section } from '../ui/Page';
import { Empty, Row, Rows } from '../ui/Rows';
import type { ToolDetails } from './WhyChain';

export function HistoryTab({ tool }: { tool: ToolDetails }) {
  const events = useQuery(api.tools.history, { toolId: tool.id });
  const now = useNow();
  if (!events) return <RowsLoading />;
  return (
    <Section title="History" note="Requests, decisions and changes to this tool. Not what people did with it.">
      {events.length === 0 ? (
        <Empty>Nothing has changed yet.</Empty>
      ) : (
        <Rows>
          {events.map((event) => (
            <Row
              key={event.id}
              title={event.detail}
              meta={`${event.actor ?? 'The app'}, ${momentWords(event.at, now)}`}
            />
          ))}
        </Rows>
      )}
    </Section>
  );
}
