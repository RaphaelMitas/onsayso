'use client';

import type { Id } from '@/convex/_generated/dataModel';
import { Section } from '../ui/Page';
import { Empty } from '../ui/Rows';

export function AgentAccess({ personId }: { personId: Id<'people'> }) {
  return (
    <Section title="Connected AI apps">
      <Empty>
        <span data-person={personId}>The connected AI apps show up here.</span>
      </Empty>
    </Section>
  );
}
