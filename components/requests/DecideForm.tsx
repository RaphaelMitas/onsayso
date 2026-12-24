'use client';

import { useMutation } from 'convex/react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { useViewer } from '@/components/shell/viewer';
import { api } from '@/convex/_generated/api';
import type { Level } from '@/convex/lib/access';
import { peopleWords } from '@/convex/lib/describe';
import { agentsOnly } from '@/lib/doors';
import { useRun } from '@/lib/useRun';
import { doingWords, firstName, upperFirst } from '@/lib/words';
import { Button } from '../ui/Button';
import { Choices } from '../ui/Choices';
import { TextArea } from '../ui/Fields';
import { PlusIcon } from '../ui/icons';
import { GroupMark, PersonMark } from '../ui/marks';
import { Hint, Problem } from '../ui/Message';
import type { RequestDetails } from './RequestReason';

type DecideFormProps = { request: RequestDetails; heading: string | null; onDecided: () => void };

export function DecideForm({ request, heading, onDecided }: DecideFormProps) {
  const { me } = useViewer();
  const decide = useMutation(api.requests.decide);
  const { run, pending, problem } = useRun();
  const [scope, setScope] = useState('person');
  const [showGroups, setShowGroups] = useState(false);
  const [level, setLevel] = useState<Level>(request.level);
  const [declining, setDeclining] = useState(false);

  const { person, tool, can } = request;
  const name = firstName(person.name);
  const group = request.groups.find(({ subject }) => subject.type === 'group' && subject.id === scope);

  const laterWords = (manager: string | null, groupName: string) => {
    if (!manager) return `Anyone who joins ${groupName} later gets it too.`;
    return manager === me.name
      ? 'You run this group. Anyone you add gets it too.'
      : `${firstName(manager)} can add anyone without asking you.`;
  };

  const open = () =>
    run(async () => {
      await decide({
        requestId: request.id,
        decision: { type: 'open', subject: group?.subject ?? { type: 'person', id: person.id }, level },
      });
      onDecided();
    });

  if (declining) return <DeclineForm request={request} onDecided={onDecided} onBack={() => setDeclining(false)} />;

  return (
    <div className="grid gap-6">
      {heading && <Hint>{heading}</Hint>}
      <div className="grid gap-2">
        <Choices<string>
          legend="Who gets it?"
          value={scope}
          onChange={setScope}
          options={[
            {
              value: 'person',
              label: `Only ${name}`,
              detail: 'Nobody else gets it.',
              mark: <PersonMark name={person.name} />,
            },
            ...(showGroups
              ? request.groups.flatMap(({ subject, name: groupName, size, manager }, index) =>
                  subject.type === 'group'
                    ? [
                        {
                          value: subject.id,
                          label: `${groupName}, ${peopleWords(size)}`,
                          detail: laterWords(manager, groupName),
                          mark: <GroupMark />,
                          autoFocus: index === 0,
                        },
                      ]
                    : [],
                )
              : []),
          ]}
        />
        {!showGroups && request.groups.length > 0 && (
          <Button look="quiet" className="-ml-2 justify-self-start text-accent" onClick={() => setShowGroups(true)}>
            <PlusIcon className="size-4" />
            Open for more people
          </Button>
        )}
      </div>
      <Choices<Level>
        legend={group ? 'What can they do?' : `What can ${name} do?`}
        value={level}
        onChange={setLevel}
        options={[
          { value: 'look', label: upperFirst(doingWords(can.look, 'look')) },
          { value: 'change', label: upperFirst(doingWords([...can.look, ...can.change], 'change')) },
        ]}
      />
      <div className="grid gap-3">
        <p className="max-w-prose">
          This covers every future use, not just this one, until you close it.{' '}
          {tool.browser === 'own'
            ? agentsOnly(tool.name)
            : `It opens ${tool.name} ${tool.browser === 'linked' ? 'in the browser and ' : ''}for ${group ? 'their' : `${name}’s`} agents.`}
          {tool.account === 'personal' && ` ${name} also needs their own account in ${tool.name}.`}
        </p>
        <Problem>{problem}</Problem>
        <div className="flex flex-wrap gap-2 max-sm:grid">
          <Button look="primary" pending={pending} onClick={() => void open()}>
            {group ? `Open for ${peopleWords(group.size)}` : `Open for ${name}`}
          </Button>
          <Button onClick={() => setDeclining(true)}>Decline</Button>
        </div>
      </div>
    </div>
  );
}

type DeclineFormProps = { request: RequestDetails; onDecided: () => void; onBack: () => void };

function DeclineForm({ request, onDecided, onBack }: DeclineFormProps) {
  const decide = useMutation(api.requests.decide);
  const { run, pending, problem } = useRun();
  const [note, setNote] = useState('');
  const name = firstName(request.person.name);

  const decline = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await decide({ requestId: request.id, decision: { type: 'decline', note } });
      onDecided();
    });
  };

  return (
    <form onSubmit={decline} className="grid gap-4">
      <TextArea
        label={`What should ${name} do instead?`}
        hint={`${name} sees this${request.agent ? `, and so does ${request.agent}` : ''}.`}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        maxLength={500}
        autoFocus
        required
      />
      <Problem>{problem}</Problem>
      <div className="flex flex-wrap gap-2 max-sm:grid">
        <Button type="submit" look="primary" pending={pending} disabled={!note.trim()}>
          Decline and send
        </Button>
        <Button onClick={onBack}>Back</Button>
      </div>
    </form>
  );
}
