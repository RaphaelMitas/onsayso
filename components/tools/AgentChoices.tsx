'use client';

import { useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useId } from 'react';
import { api } from '@/convex/_generated/api';
import { covers, modeOf } from '@/convex/lib/access';
import { useRun } from '@/lib/useRun';
import { firstName } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Segmented } from '../ui/Choices';
import { Problem } from '../ui/Message';
import type { ToolDetails } from './WhyChain';

type Action = ToolDetails['actions'][number];

export function AgentChoices({ tool }: { tool: ToolDetails }) {
  const actions = tool.actions.filter((action) => action.enabled);
  return (
    <ul className="divide-y divide-line border-y border-line">
      {actions.map((action) =>
        covers(tool.level, action.level) ? (
          <ActionChoice key={action.id} tool={tool} action={action} />
        ) : (
          <li key={action.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 text-soft">
            <span>{action.title}</span>
            <span>Not open to you</span>
          </li>
        ),
      )}
    </ul>
  );
}

function ActionChoice({ tool, action }: { tool: ToolDetails; action: Action }) {
  const save = useMutation(api.agentSettings.set).withOptimisticUpdate((store, { action: name, choice }) => {
    const current: FunctionReturnType<typeof api.tools.get> | undefined = store.getQuery(api.tools.get, {
      slug: tool.slug,
    });
    if (!current || !choice) return;
    store.setQuery(api.tools.get, { slug: tool.slug }, { ...current, choices: { ...current.choices, [name]: choice } });
  });
  const { me } = useViewer();
  const { run, problem } = useRun();
  const noteId = useId();
  const isForPeople = action.check === 'people';
  const always = action.check === 'always';
  const isYours = tool.owner.id === me.id;
  const owner = isYours ? 'You' : firstName(tool.owner.name ?? 'The owner');
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1 basis-52">
          <div className="font-medium">{action.title}</div>
          <div className="text-soft">{action.description}</div>
        </div>
        <Segmented
          label={action.title}
          value={modeOf(action.check, tool.choices[action.name])}
          describedBy={always || isForPeople ? noteId : undefined}
          onChange={(choice) =>
            void run(async () => void (await save({ toolId: tool.id, action: action.name, choice })))
          }
          options={[
            { value: 'run', label: 'Go ahead', disabled: always || isForPeople },
            { value: 'ask', label: 'Ask me first', disabled: isForPeople },
            { value: 'never', label: 'Never' },
          ]}
        />
      </div>
      {always && (
        <p id={noteId} className="mt-1.5 text-soft">
          {owner} {isYours ? 'want' : 'wants'} a check every time, so agents can’t just go ahead.
        </p>
      )}
      {isForPeople && (
        <p id={noteId} className="mt-1.5 text-soft">
          {owner} {isYours ? 'keep' : 'keeps'} this for people. Agents can’t do it.
        </p>
      )}
      <Problem>{problem}</Problem>
    </li>
  );
}
