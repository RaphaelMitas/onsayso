'use client';

import { useMutation } from 'convex/react';
import type { FunctionArgs } from 'convex/server';
import Link from 'next/link';
import { useState } from 'react';
import { useViewer } from '@/components/shell/viewer';
import { api } from '@/convex/_generated/api';
import type { Level } from '@/convex/lib/access';
import { peopleWords } from '@/convex/lib/describe';
import { agentsOnly, doorWords } from '@/lib/doors';
import { focusChosen } from '@/lib/focusOnMount';
import { useRun } from '@/lib/useRun';
import { doingWords, firstName, joinWords, upperFirst } from '@/lib/words';
import { Button } from '../ui/Button';
import { Choices, Segmented } from '../ui/Choices';
import { TextField } from '../ui/Fields';
import { PlusIcon } from '../ui/icons';
import { GroupMark, PersonMark } from '../ui/marks';
import { Hint, Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { Status } from '../ui/Status';
import { BeyondFacts, DecideFacts } from './DecideFacts';
import { DecisionBar, DecisionButtons } from './DecisionBar';
import { GroupMembers } from './GroupMembers';
import { NoteDialog } from './NoteDialog';
import type { RequestDetails } from './RequestReason';

type Decision = FunctionArgs<typeof api.requests.decide>['decision'];
type DecideFormProps = {
  request: RequestDetails;
  heading: string | null;
  news: string | null;
  onRead: () => void;
  onDecided: () => void;
};

export function DecideForm({ request, heading, news, onRead, onDecided }: DecideFormProps) {
  const { me } = useViewer();
  const decide = useMutation(api.requests.decide);
  const askBack = useMutation(api.requests.askBack);
  const { run, pending, problem } = useRun();
  const [scope, setScope] = useState('person');
  const [showGroups, setShowGroups] = useState(false);
  const [showChoices, setShowChoices] = useState(false);
  const [level, setLevel] = useState<Level>(request.level);
  const [lasting, setLasting] = useState<'always' | 'once'>(request.facts?.startsOnce ? 'once' : 'always');
  const [note, setNote] = useState('');
  const [writing, setWriting] = useState<'decline' | 'question' | null>(null);

  const { person, tool, can, attempt, question, beyond } = request;
  const name = firstName(person.name);
  const isOnce = beyond !== null || (lasting === 'once' && attempt?.canOnce === true);
  const owner = firstName(tool.owner ?? 'the owner');
  const canGiveMore = request.canManage || request.level === 'change';
  const isLess = level === 'look' && request.level === 'change';
  const isNothingKnown = attempt === null || attempt.missing.length === attempt.facts.length;
  const isVague = request.level === 'change' && !attempt?.canOnce && isNothingKnown;
  const canAsk = !question?.isOpen && !request.isMine;
  const askFirst = isVague && !question && canAsk;
  const askButton = canAsk && (
    <Button look={askFirst ? 'primary' : 'secondary'} onClick={() => setWriting('question')}>
      Ask what for
    </Button>
  );
  const group = request.groups.find(({ subject }) => subject.type === 'group' && subject.id === scope);

  const send = async (decision: Decision) => {
    await decide({ requestId: request.id, seen: { level: request.level, version: request.version }, decision });
    onDecided();
  };
  const open = () =>
    run(async () => {
      const subject = group?.subject ?? { type: 'person' as const, id: person.id };
      await send(isOnce ? { type: 'once' } : { type: 'open', subject, level, note: isLess ? note : undefined });
    });

  const laterWords = (manager: string | null, groupName: string) => {
    if (!manager) return `Anyone who joins ${groupName} later gets it too.`;
    return manager === me.name
      ? 'You run this group. Anyone you add gets it too.'
      : `${firstName(manager)} can add anyone without asking you.`;
  };

  const choices = (
    <div ref={focusChosen} className="grid gap-6">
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
        {group && <GroupMembers group={group} team={person.team} />}
      </div>
      {canGiveMore && (
        <Choices<Level>
          legend={group ? 'What can they do?' : `What can ${name} do?`}
          value={level}
          onChange={setLevel}
          options={[
            { value: 'look', label: upperFirst(doingWords(can.look, 'look')) },
            { value: 'change', label: upperFirst(doingWords([...can.look, ...can.change], 'change')) },
          ]}
        />
      )}
      {!request.canManage && (
        <p className="text-soft">{`You decide for ${owner}, so only ${name} can get it, and not more than was asked for.`}</p>
      )}
      {isLess && (
        <TextField
          label="Why only this?"
          hint={`Optional. ${name} sees it${request.agent ? `, and so does ${request.agent}` : ''}.`}
          value={note}
          onValueChange={setNote}
          maxLength={500}
        />
      )}
    </div>
  );

  const doing = doingWords(level === 'change' ? [...can.look, ...can.change] : can.look, level);
  const who = group ? `For all ${peopleWords(group.size)} in ${group.name}` : `For ${name} only`;
  const doors = tool.browser === 'own' ? 'through AI apps' : doorWords(tool.browser);
  const until = request.canManage ? 'until you close it' : `until ${owner} closes it`;
  const always = `${who}, ${until}: ${doing}, ${doors}.`;
  const lookUp = `It can also look up the same thing in ${tool.name}${attempt?.missing.length ? ` to find the ${joinWords(attempt.missing)}` : ''}, until 15 minutes after.`;
  const onceWords = `${attempt?.agent ?? 'The AI app'} may do exactly what is written above, one time.${!beyond && request.level === 'change' ? ` ${lookUp}` : ''} ${beyond ? 'The limit stays as it is.' : 'Nothing else opens, also not in the browser.'}${attempt?.needsOk ? ` ${name} still has to say yes first.` : ''}`;

  return (
    <div className="grid gap-4">
      {heading && <Hint>{heading}</Hint>}
      {beyond && (
        <Hint>
          <span className="font-medium">{beyond.why}</span>{' '}
          {request.canManage && (
            <Link
              href={`/tools/${tool.slug}?tab=actions&limit=${beyond.action}`}
              className="underline underline-offset-3"
            >
              Change the limit
            </Link>
          )}
        </Hint>
      )}
      {!beyond && attempt?.canOnce && (
        <Segmented<'always' | 'once'>
          label="How long is this for?"
          value={lasting}
          onChange={setLasting}
          options={[
            { value: 'once', label: 'Only this once' },
            { value: 'always', label: 'From now on' },
          ]}
        />
      )}
      {showChoices && !isOnce && choices}
      <div className="grid gap-1">
        <p className="max-w-prose">
          {isOnce ? onceWords : always}{' '}
          {!showChoices && !isOnce && (
            <Button look="quiet" className="-my-2.5 px-1! text-accent" onClick={() => setShowChoices(true)}>
              Change
            </Button>
          )}
        </p>
        {!isOnce && tool.browser === 'own' && <p className="max-w-prose text-soft">{agentsOnly(tool.name)}</p>}
        {!isOnce && tool.account === 'personal' && (
          <p className="max-w-prose text-soft">
            {group ? 'Each person' : name} also needs their own account in {tool.name}.
          </p>
        )}
      </div>
      {beyond?.lastDay && request.facts && (
        <BeyondFacts request={request} facts={request.facts} lastDay={beyond.lastDay} />
      )}
      {!beyond && request.facts && (
        <DecideFacts request={request} facts={request.facts} level={isOnce ? null : level} isGroup={Boolean(group)} />
      )}
      <DecisionBar>
        {news ? (
          <>
            <p role="alert" className="font-medium wrap-anywhere">
              {news}
            </p>
            <DecisionButtons>
              <Button look="primary" onClick={onRead}>
                Read it and decide
              </Button>
            </DecisionButtons>
          </>
        ) : (
          <>
            {question?.isOpen && (
              <p className="wrap-anywhere max-md:line-clamp-2">
                <Status tone="wait">Waiting for {name}</Status>
                <span className="text-soft"> to answer “{question.text}” You can still decide.</span>
              </p>
            )}
            <Problem>{problem}</Problem>
            <DecisionButtons>
              {askFirst && askButton}
              <Button
                look={askFirst || question?.isOpen ? 'secondary' : 'primary'}
                pending={pending}
                onClick={() => void open()}
              >
                {isOnce ? 'Allow this once' : group ? `Open for ${peopleWords(group.size)}` : `Open for ${name}`}
              </Button>
              <Button onClick={() => setWriting('decline')}>Decline</Button>
              {!askFirst && askButton}
            </DecisionButtons>
          </>
        )}
      </DecisionBar>
      {writing === 'decline' && (
        <NoteDialog
          title={`Decline ${name}’s request?`}
          label={`What should ${name} do instead?`}
          hint={`Optional. ${name} sees this${request.agent ? `, and so does ${request.agent}` : ''}.`}
          confirm={(text) => (text ? 'Decline and send' : 'Decline')}
          onSend={async (text) => await send({ type: 'decline', note: text })}
          onClose={() => setWriting(null)}
        />
      )}
      {writing === 'question' && (
        <NoteDialog
          title={`Ask ${name}`}
          label="What do you want to know?"
          hint={`The request stays open. ${name} sees this${request.agent ? `, and so does ${request.agent}` : ''}.`}
          start="What do you need it for?"
          required
          confirm={() => 'Send question'}
          onSend={async (text) => {
            await askBack({ requestId: request.id, text });
            notify(`${name} has your question`);
          }}
          onClose={() => setWriting(null)}
        />
      )}
    </div>
  );
}
