'use client';

import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Doc, Id } from '@/convex/_generated/dataModel';
import type { Level } from '@/convex/lib/access';
import { youGetWords } from '@/lib/doors';
import { doingWords, levelLabel, upperFirst } from '@/lib/words';
import { useRun } from '@/lib/useRun';
import { Choices } from '../ui/Choices';
import { ConfirmDialog } from '../ui/Dialog';
import { TextArea } from '../ui/Fields';
import { ToolMark } from '../ui/marks';
import { useNotify } from '../ui/Notice';

type Tool = { id: Id<'tools'>; slug: string; name: string; level: Level | null; browser: Doc<'tools'>['browser'] };

export function RequestDialog({ tool, decider, onClose }: { tool: Tool; decider: string; onClose: () => void }) {
  const actions = useQuery(api.tools.get, { slug: tool.slug })?.actions ?? [];
  const make = useMutation(api.requests.make);
  const { run, ...state } = useRun();
  const notify = useNotify();
  const [level, setLevel] = useState<Level>(tool.level ? 'change' : 'look');
  const [reason, setReason] = useState('');

  const titles = (wanted: Level) => actions.filter((action) => action.level === wanted).map((action) => action.title);
  const lookTitles = titles('look');
  const changeTitles = [...lookTitles, ...titles('change')];

  const send = () =>
    run(async () => {
      await make({ toolId: tool.id, level, reason });
      notify(`${decider} has your request`);
      onClose();
    });

  return (
    <ConfirmDialog
      title={tool.level ? `Ask to change things in ${tool.name}` : `Ask for ${tool.name}`}
      mark={<ToolMark slug={tool.slug} name={tool.name} />}
      confirm="Send request"
      disabled={!reason.trim()}
      onConfirm={() => void send()}
      onClose={onClose}
      {...state}
    >
      <TextArea
        label="What do you need it for?"
        hint={`${decider} reads this and decides.`}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        maxLength={500}
        required
      />
      {!tool.level && (
        <Choices<Level>
          legend="What do you want to do?"
          value={level}
          onChange={setLevel}
          options={[
            { value: 'look', label: levelLabel.look, detail: upperFirst(doingWords(lookTitles, 'look')) },
            { value: 'change', label: levelLabel.change, detail: upperFirst(doingWords(changeTitles, 'change')) },
          ]}
        />
      )}
      <p className="text-soft">{youGetWords(tool)}</p>
    </ConfirmDialog>
  );
}
