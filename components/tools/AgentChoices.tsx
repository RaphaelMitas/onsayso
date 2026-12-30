'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useId } from 'react';
import { api } from '@/convex/_generated/api';
import { covers, modeOf } from '@/convex/lib/access';
import { summaryOf } from '@/convex/lib/actionAdvice';
import { useRun } from '@/lib/useRun';
import { firstName } from '@/lib/words';
import { useViewer } from '../shell/viewer';
import { Button } from '../ui/Button';
import { Segmented } from '../ui/Choices';
import { Problem } from '../ui/Message';
import type { ToolDetails } from './WhyChain';

type Action = ToolDetails['actions'][number];
type AppChoice = FunctionReturnType<typeof api.agentSettings.apps>[number];

export function AgentChoices({ tool }: { tool: ToolDetails }) {
  const apps = useQuery(api.agentSettings.apps, { toolId: tool.id }) ?? [];
  const actions = tool.actions.filter((action) => action.enabled);
  return (
    <ul className="divide-y divide-line border-y border-line">
      {actions.map((action) =>
        covers(tool.level, action.level) ? (
          <ActionChoice
            key={action.id}
            tool={tool}
            action={action}
            apps={apps.filter((each) => each.action === action.name)}
          />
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

function AppGoesAhead({ choice }: { choice: AppChoice }) {
  const askAgain = useMutation(api.agentSettings.askAgain);
  const { run, pending, problem } = useRun();
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-3">
      <p>
        <strong className="font-semibold">{choice.app}</strong> goes ahead without asking.
      </p>
      <Button pending={pending} onClick={() => void run(async () => void (await askAgain({ settingId: choice.id })))}>
        Ask me again
      </Button>
      <Problem>{problem}</Problem>
    </div>
  );
}

type ActionChoiceProps = { tool: ToolDetails; action: Action; apps: AppChoice[] };

function ActionChoice({ tool, action, apps }: ActionChoiceProps) {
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
          <div className="text-soft">{summaryOf(action.description)}</div>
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
          {owner} {isYours ? 'want' : 'wants'} a check every time, so AI apps can’t just go ahead.
        </p>
      )}
      {action.limitWords && (
        <p className="mt-1.5 text-soft">
          Goes ahead {action.limitWords}. Above that, {isYours ? 'you are' : `${owner} is`} asked each time.
        </p>
      )}
      {isForPeople && (
        <p id={noteId} className="mt-1.5 text-soft">
          {owner} {isYours ? 'keep' : 'keeps'} this for people. AI apps can’t do it.
        </p>
      )}
      {action.check === 'ask' && tool.choices[action.name] === 'run' && (
        <p className="mt-1.5 text-soft">This is for the AI apps you had when you chose it. A new one asks first.</p>
      )}
      {!always && !isForPeople && apps.map((choice) => <AppGoesAhead key={choice.id} choice={choice} />)}
      <Problem>{problem}</Problem>
    </li>
  );
}
