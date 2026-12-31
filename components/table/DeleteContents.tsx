'use client';

import { useMutation } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';
import type { ToolDetails } from '../tools/WhyChain';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { notify } from '../ui/Notice';
import { Row } from '../ui/Rows';

export function DeleteContents({ tool }: { tool: ToolDetails }) {
  const clear = useMutation(api.tables.clear);
  const { run, ...state } = useRun();
  const [asking, setAsking] = useState(false);
  const confirm = () =>
    run(async () => {
      await clear({ toolId: tool.id });
      notify(`${tool.name} is empty now`);
    });
  return (
    <Row
      title="Delete what is in it"
      meta="For example when something was pasted that should not be here."
      aside={<Button onClick={() => setAsking(true)}>Delete</Button>}
    >
      {asking && (
        <ConfirmDialog
          title={`Delete everything in ${tool.name}?`}
          confirm="Delete everything"
          danger
          onConfirm={confirm}
          onClose={() => setAsking(false)}
          {...state}
        >
          <p>The headings and all rows are gone for good, also for you. You can paste a new version afterwards.</p>
          <p className="text-soft">
            What AI apps already sent stays in each person’s record until it is deleted there.
          </p>
        </ConfirmDialog>
      )}
    </Row>
  );
}
