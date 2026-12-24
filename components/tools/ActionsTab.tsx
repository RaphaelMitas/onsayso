'use client';

import { useMutation } from 'convex/react';
import type { FunctionArgs } from 'convex/server';
import { api } from '@/convex/_generated/api';
import type { Level } from '@/convex/lib/access';
import { useRun } from '@/lib/useRun';
import { Switch } from '../ui/Choices';
import { Select } from '../ui/Fields';
import { Problem } from '../ui/Message';
import { useNotify } from '../ui/Notice';
import { Section } from '../ui/Page';
import { Empty } from '../ui/Rows';
import type { ToolDetails } from './WhyChain';

type Action = ToolDetails['actions'][number];
export type Check = Action['check'];

export const levelOptions: { value: Level; label: string }[] = [
  { value: 'look', label: 'Looks things up' },
  { value: 'change', label: 'Changes things' },
];

export const checkOptions: { value: Check; label: string }[] = [
  { value: 'run', label: 'Agents go ahead' },
  { value: 'ask', label: 'Ask the person first' },
  { value: 'always', label: 'Always ask, no exceptions' },
];

export function ActionsTab({ tool }: { tool: ToolDetails }) {
  return (
    <Section
      title="Actions"
      note="What agents can do in this tool, and whether the person has to say yes each time. People can be stricter for their own agents, never looser than “Always ask”."
    >
      {tool.actions.length === 0 ? (
        <Empty>This tool has no actions for agents. People can still open it in the browser.</Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {tool.actions.map((action) => (
            <ActionRow key={action.id} action={action} />
          ))}
        </ul>
      )}
    </Section>
  );
}

function ActionRow({ action }: { action: Action }) {
  const update = useMutation(api.tools.updateAction);
  const { run, pending, problem } = useRun();
  const notify = useNotify();
  const save = (change: Omit<FunctionArgs<typeof api.tools.updateAction>, 'actionId'>) =>
    void run(async () => {
      await update({ actionId: action.id, ...change });
      notify(`${action.title} updated`);
    });
  return (
    <li className="py-3">
      <div className="flex items-start gap-4">
        <div className={`min-w-0 flex-1 ${action.enabled ? '' : 'opacity-60'}`}>
          <div className="font-medium">{action.title}</div>
          <div className="text-soft">{action.description}</div>
        </div>
        <Switch
          label={`${action.title} is on`}
          checked={action.enabled}
          disabled={pending}
          onChange={(enabled) => save({ enabled })}
        />
      </div>
      {action.enabled && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Select
            label={`What “${action.title}” does`}
            value={action.level}
            options={levelOptions}
            disabled={pending}
            onChange={(level) => save({ level })}
          />
          <Select
            label={`When agents use “${action.title}”`}
            value={action.check}
            options={checkOptions}
            disabled={pending}
            onChange={(check) => save({ check })}
          />
        </div>
      )}
      <Problem>{problem}</Problem>
    </li>
  );
}
