'use client';

import { useAction, useMutation } from 'convex/react';
import type { FunctionArgs } from 'convex/server';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { summaryOf } from '@/convex/lib/actionAdvice';
import { loosens } from '@/convex/lib/changeWords';
import { plural } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { Button, ButtonLink } from '../ui/Button';
import { Switch } from '../ui/Choices';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Section } from '../ui/Page';
import { Empty } from '../ui/Rows';
import type { AppAction, Chosen } from './ActionPicker';
import { ActionPicker, choicesOf } from './ActionPicker';
import type { Rules } from './ActionRules';
import { ActionRules } from './ActionRules';
import type { Recording } from './RecordChoice';
import { RecordChoice } from './RecordChoice';
import { LimitEditor } from './LimitEditor';
import { LoosenRule } from './LoosenRule';
import type { ToolDetails } from './WhyChain';

type Action = ToolDetails['actions'][number];

export function ActionsTab({ tool }: { tool: ToolDetails }) {
  const loadMore = useAction(api.cloud.moreActions);
  const { run, pending, problem } = useRun();
  const [more, setMore] = useState<AppAction[] | null>(null);
  const wanted = useSearchParams().get('limit');
  const limited = tool.actions.find((action) => action.name === wanted && action.limitFields.length > 0);
  if (limited) return <LimitEditor tool={tool} action={limited} />;
  if (more) return <AddActions tool={tool} actions={more} onClose={() => setMore(null)} />;
  return (
    <Section
      title="Actions"
      note="What AI apps can do in this tool, and whether the person has to say yes each time. People can be stricter for their own AI apps, never looser than “Always ask”."
      aside={
        tool.kind === 'cloud' && (
          <Button pending={pending} onClick={() => void run(async () => setMore(await loadMore({ toolId: tool.id })))}>
            Add actions
          </Button>
        )
      }
    >
      <Problem>{problem}</Problem>
      {tool.actions.length === 0 ? (
        <Empty>This tool has no actions for AI apps. People can still open it in the browser.</Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {tool.actions.map((action) => (
            <ActionRow key={action.id} tool={tool} action={action} />
          ))}
        </ul>
      )}
    </Section>
  );
}

type AddActionsProps = { tool: ToolDetails; actions: AppAction[]; onClose: () => void };

function AddActions({ tool, actions, onClose }: AddActionsProps) {
  const addActions = useAction(api.cloud.addActions);
  const { run, pending, problem } = useRun();
  const [chosen, setChosen] = useState<Chosen>({});
  const [recording, setRecording] = useState<Recording | null>(null);
  const picked = choicesOf(chosen);
  const isFirstChange =
    !tool.logInputs &&
    tool.actions.every(({ level }) => level === 'look') &&
    picked.some(({ level }) => level === 'change');
  const words = plural(picked.length, 'action', 'actions');
  const add = () =>
    void run(async () => {
      await addActions({
        toolId: tool.id,
        actions: picked,
        logInputs: isFirstChange && recording ? recording === 'yes' : undefined,
      });
      notify(`${words} added to ${tool.name}`);
      onClose();
    });
  return (
    <Section
      title={`Add actions to ${tool.name}`}
      note={`Everyone who can use ${tool.name} gets them, for their AI apps too. People who can only look things up don’t get the ones that change things.`}
    >
      {actions.length === 0 ? (
        <Empty>{tool.name} has no other actions.</Empty>
      ) : (
        <ActionPicker actions={actions} chosen={chosen} onChange={setChosen} />
      )}
      {isFirstChange && (
        <div className="mt-6">
          <RecordChoice tool={tool.name} value={recording} onChange={setRecording} />
        </div>
      )}
      <Problem>{problem}</Problem>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button
          look="primary"
          pending={pending}
          disabled={picked.length === 0 || (isFirstChange && !recording)}
          onClick={add}
        >
          {picked.length === 0 ? 'Add actions' : `Add ${words}`}
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Section>
  );
}

function ActionRow({ tool, action }: { tool: ToolDetails; action: Action }) {
  const router = useRouter();
  const editor = `/tools/${tool.slug}?tab=actions&limit=${action.name}`;
  const canLimit = action.limitFields.length > 0;
  const isLimited = action.check === 'limit';
  const upTo = `Go ahead up to ${action.limitUpTo ?? 'a limit'}`;
  const update = useMutation(api.tools.updateAction);
  const { run, pending, problem } = useRun();
  const [looser, setLooser] = useState<Partial<Rules> | null>(null);
  const save = (change: Omit<FunctionArgs<typeof api.tools.updateAction>, 'actionId'>) =>
    run(async () => {
      await update({ actionId: action.id, ...change });
      notify(`${action.title} updated`);
    });
  const changeRules = (change: Partial<Rules>) => {
    if (change.check === 'limit') return router.push(editor);
    if (loosens(action, { ...action, ...change })) setLooser(change);
    else void save(change);
  };
  return (
    <li className="py-3">
      <div className="flex items-start gap-4">
        <div className={`min-w-0 flex-1 ${action.enabled ? '' : 'opacity-60'}`}>
          <div className="font-medium">{action.title}</div>
          <div className="text-soft">{summaryOf(action.description)}</div>
        </div>
        <Switch
          label={`${action.title} is on`}
          checked={action.enabled}
          pending={pending}
          onChange={(enabled) => void save({ enabled })}
        />
      </div>
      {action.enabled && tool.kind !== 'table' && (
        <div className="flex flex-wrap items-end gap-2">
          <ActionRules
            title={action.title}
            rules={action}
            pending={pending}
            onChange={changeRules}
            limitLabel={
              isLimited && !action.limit ? 'Ask the owner each time' : isLimited || canLimit ? upTo : undefined
            }
          />
          {isLimited && canLimit && <ButtonLink href={editor}>Change the limit</ButtonLink>}
          {action.hasCurrency && (action.check === 'ask' || action.check === 'always') && (
            <p className="basis-full text-soft">This can be in different currencies, so it has no limit and asks.</p>
          )}
        </div>
      )}
      {looser ? (
        <LoosenRule
          title={action.title}
          before={action}
          after={{ ...action, ...looser }}
          pending={pending}
          problem={problem}
          onConfirm={() => save(looser)}
          onClose={() => setLooser(null)}
        />
      ) : (
        <Problem>{problem}</Problem>
      )}
    </li>
  );
}
