'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import type { Level } from '@/convex/lib/access';
import { doingWords, firstName, levelLabel, upperFirst } from '@/lib/words';
import { useRun } from '@/lib/useRun';
import { Button } from '../ui/Button';
import { Choices } from '../ui/Choices';
import { Dialog } from '../ui/Dialog';
import { TextArea } from '../ui/Fields';
import { ToolMark } from '../ui/marks';
import { Problem } from '../ui/Message';
import { useNotify } from '../ui/Notice';

type Tool = { id: Id<'tools'>; slug: string; name: string; level: Level | null };

export function RequestDialog({ tool, owner, onClose }: { tool: Tool; owner: string; onClose: () => void }) {
  const actions = useQuery(api.tools.get, { slug: tool.slug })?.actions ?? [];
  const make = useMutation(api.requests.make);
  const { run, pending, problem } = useRun();
  const notify = useNotify();
  const [level, setLevel] = useState<Level>(tool.level ? 'change' : 'look');
  const [reason, setReason] = useState('');

  const titles = (wanted: Level) => actions.filter((action) => action.level === wanted).map((action) => action.title);
  const lookTitles = titles('look');
  const changeTitles = [...lookTitles, ...titles('change')];

  const send = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await make({ toolId: tool.id, level, reason });
      notify(`${firstName(owner)} has your request`);
      onClose();
    });
  };

  return (
    <Dialog
      title={tool.level ? `Ask to change things in ${tool.name}` : `Ask for ${tool.name}`}
      mark={<ToolMark slug={tool.slug} name={tool.name} />}
      onClose={onClose}
    >
      <form onSubmit={send} className="grid gap-4">
        <TextArea
          label="What do you need it for?"
          hint={`${firstName(owner)} reads this and decides.`}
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
        <p className="text-soft">You get it in the browser and for your agents together.</p>
        <Problem>{problem}</Problem>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" look="primary" pending={pending} disabled={!reason.trim()}>
            Send request
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Dialog>
  );
}
