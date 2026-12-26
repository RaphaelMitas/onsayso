'use client';

import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Doc, Id } from '@/convex/_generated/dataModel';
import type { Level } from '@/convex/lib/access';
import { youGetWords } from '@/lib/doors';
import { doingWords, levelLabel, upperFirst } from '@/lib/words';
import { useRun } from '@/lib/useRun';
import type { Deciders } from '../requests/waitWords';
import { deciderName, decidesWords, waitWords } from '../requests/waitWords';
import { useViewer } from '../shell/viewer';
import { Choices } from '../ui/Choices';
import { ConfirmDialog } from '../ui/Dialog';
import { TextArea } from '../ui/Fields';
import { ToolMark } from '../ui/marks';
import { notify } from '../ui/Notice';

type Tool = {
  id: Id<'tools'>;
  slug: string;
  name: string;
  level: Level | null;
  browser: Doc<'tools'>['browser'];
  deciders: Deciders;
};

export function RequestDialog({ tool, onClose }: { tool: Tool; onClose: () => void }) {
  const { company } = useViewer();
  const actions = useQuery(api.tools.get, { slug: tool.slug })?.actions ?? [];
  const make = useMutation(api.requests.make);
  const { run, ...state } = useRun();
  const [chosen, setChosen] = useState<Level | null>(null);
  const [reason, setReason] = useState('');

  const titles = (wanted: Level) =>
    actions.filter((action) => action.enabled && action.level === wanted).map((action) => action.title);
  const lookTitles = titles('look');
  const changeTitles = titles('change');
  const only = lookTitles.length === 0 ? 'change' : changeTitles.length === 0 ? 'look' : null;
  const isSettled = tool.level !== null || (actions.length > 0 && only !== null);
  const level = tool.level ? 'change' : isSettled ? only : chosen;

  const send = () =>
    run(async () => {
      if (!level) return;
      const requestId = await make({ toolId: tool.id, level, reason });
      const [, ...next] = waitWords({ ...tool.deciders, escalated: false }, company.sendsMail);
      const href = `/requests/${requestId}`;
      notify(`${upperFirst(deciderName(tool.deciders))} has your request. ${next.join(' ')}`, {
        label: 'See it',
        href,
      });
      onClose();
    });

  return (
    <ConfirmDialog
      title={tool.level ? `Ask to change things in ${tool.name}` : `Ask for ${tool.name}`}
      mark={<ToolMark slug={tool.slug} name={tool.name} />}
      confirm="Send request"
      disabled={!reason.trim() || !level}
      onConfirm={send}
      onClose={onClose}
      {...state}
    >
      <TextArea
        label="What do you need it for?"
        hint={decidesWords(tool.deciders, ' after reading this')}
        value={reason}
        onValueChange={setReason}
        maxLength={500}
        required
      />
      {!isSettled && (
        <Choices<Level>
          legend="What do you want to do?"
          value={chosen}
          onChange={setChosen}
          options={[
            { value: 'look', label: levelLabel.look, detail: upperFirst(doingWords(lookTitles, 'look')) },
            {
              value: 'change',
              label: levelLabel.change,
              detail: upperFirst(doingWords([...lookTitles, ...changeTitles], 'change')),
            },
          ]}
        />
      )}
      <p className="text-soft">{youGetWords(tool)}</p>
    </ConfirmDialog>
  );
}
