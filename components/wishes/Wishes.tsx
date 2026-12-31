'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useSearchParams } from 'next/navigation';
import type { FormEvent, ReactNode } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { peopleWords } from '@/convex/lib/describe';
import { matches } from '@/convex/lib/matching';
import { useRun } from '@/lib/useRun';
import { aboutTool, firstName, joinWords } from '@/lib/words';
import { mailWords } from '../requests/waitWords';
import { useViewer } from '../shell/viewer';
import { Button, ButtonLink } from '../ui/Button';
import { ConfirmDialog, Dialog } from '../ui/Dialog';
import { TextArea } from '../ui/Fields';
import { ToolMark } from '../ui/marks';
import { Problem } from '../ui/Message';
import { notify } from '../ui/Notice';
import { RowsLoading, Section } from '../ui/Page';
import { Picker } from '../ui/Picker';
import { Empty, Row, Rows } from '../ui/Rows';
import { Status } from '../ui/Status';

type Wish = FunctionReturnType<typeof api.wishes.list>['waiting'][number];

export function MyWishes() {
  const { company } = useViewer();
  const wishes = useQuery(api.wishes.list);
  const mine = wishes?.waiting.filter((wish) => wish.isMine) ?? [];
  const others = wishes?.waiting.filter((wish) => !wish.isMine) ?? [];
  const answered = wishes?.answered.filter((wish) => wish.isMine) ?? [];
  return (
    <>
      <NewWish />
      {!wishes && <RowsLoading count={2} />}
      {mine.length + answered.length > 0 && (
        <Section title="What you asked for" note={mine.length > 0 && mailWords(company.sendsMail)}>
          <Rows>
            {mine.map((wish) => (
              <WishRow key={wish.id} wish={wish} aside={<TakeBack wish={wish} />}>
                <Status tone="wait">Waiting for an admin</Status>
                {wish.people > 1 && `, ${peopleWords(wish.people)} need this`}
              </WishRow>
            ))}
            {answered.map((wish) => (
              <WishRow key={wish.id} wish={wish} aside={<SeeTool wish={wish} />}>
                <Answered wish={wish} />
              </WishRow>
            ))}
          </Rows>
        </Section>
      )}
      {others.length > 0 && (
        <Section
          title="Others need these"
          note="If it is what you need too, say so. That is quicker than asking again."
        >
          <Rows>
            {others.map((wish) => (
              <WishRow key={wish.id} wish={wish} aside={<Join wish={wish} />}>
                {peopleWords(wish.people)} {wish.people === 1 ? 'needs' : 'need'} this
              </WishRow>
            ))}
          </Rows>
        </Section>
      )}
    </>
  );
}

function NewWish() {
  const make = useMutation(api.wishes.make);
  const { run, pending, problem } = useRun();
  const [text, setText] = useState(useSearchParams().get('wish') ?? '');
  const send = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await make({ text });
      setText('');
      notify('The admins have your wish');
    });
  };
  return (
    <form onSubmit={send} className="grid max-w-xl gap-3">
      <TextArea
        label="What do you need, and what for?"
        hint="Everyone here can read this. Only the admins see that it is from you."
        placeholder="For example: a shared calendar for the repair vans, so we stop booking them twice."
        value={text}
        onValueChange={setText}
        maxLength={300}
        required
      />
      <Problem>{problem}</Problem>
      <Button type="submit" look="primary" className="justify-self-start" disabled={!text.trim()} pending={pending}>
        Send to the admins
      </Button>
    </form>
  );
}

function WishRow({ wish, aside, children }: { wish: Wish; aside: ReactNode; children: ReactNode }) {
  return <Row title={wish.text} meta={children} aside={aside} />;
}

function Answered({ wish }: { wish: Wish }) {
  const by = firstName(wish.answeredBy ?? 'An admin');
  return (
    <>
      {wish.status === 'added' ? (
        <Status tone="ok">{wish.tool ? `${wish.tool.name} does this` : 'Added'}</Status>
      ) : (
        <Status tone="no">{by} said no</Status>
      )}
      {wish.note && <p>“{wish.note}”</p>}
    </>
  );
}

const SeeTool = ({ wish }: { wish: Wish }) =>
  wish.tool && <ButtonLink href={`/tools/${wish.tool.slug}`}>See {wish.tool.name}</ButtonLink>;

function Join({ wish }: { wish: Wish }) {
  const join = useMutation(api.wishes.join);
  const { run, pending, problem } = useRun();
  return (
    <>
      <Button
        pending={pending}
        aria-label={`I need this too: ${wish.text}`}
        onClick={() =>
          void run(async () => {
            await join({ wishId: wish.id });
            notify('Added you. You hear about the answer too.');
          })
        }
      >
        I need this too
      </Button>
      <Problem>{problem}</Problem>
    </>
  );
}

function TakeBack({ wish }: { wish: Wish }) {
  const takeBack = useMutation(api.wishes.takeBack);
  const { run, pending, problem } = useRun();
  return (
    <>
      <Button
        pending={pending}
        aria-label={`Take back: ${wish.text}`}
        onClick={() =>
          void run(async () => {
            await takeBack({ wishId: wish.id });
            notify('Taken back');
          })
        }
      >
        Take back
      </Button>
      <Problem>{problem}</Problem>
    </>
  );
}

export function WishesToAnswer() {
  const wishes = useQuery(api.wishes.list);
  const [answering, setAnswering] = useState<{ wish: Wish; how: 'tool' | 'no' } | null>(null);
  if (!wishes) return <RowsLoading />;
  const { waiting, answered } = wishes;
  return (
    <>
      <Section title="Waiting for an answer">
        {waiting.length === 0 ? (
          <Empty>Nobody is missing a tool right now.</Empty>
        ) : (
          <Rows>
            {waiting.map((wish) => (
              <Row
                key={wish.id}
                title={wish.text}
                meta={joinWords(wish.names ?? [])}
                stacked
                aside={
                  <>
                    <Button
                      onClick={() => setAnswering({ wish, how: 'tool' })}
                      aria-label={`Name a tool for: ${wish.text}`}
                    >
                      There is a tool
                    </Button>
                    <Button onClick={() => setAnswering({ wish, how: 'no' })} aria-label={`Say no to: ${wish.text}`}>
                      Say no
                    </Button>
                  </>
                }
              />
            ))}
          </Rows>
        )}
      </Section>
      {answered.length > 0 && (
        <Section title="Answered">
          <Rows>
            {answered.map((wish) => (
              <WishRow key={wish.id} wish={wish} aside={<SeeTool wish={wish} />}>
                {joinWords(wish.names ?? [])}
                <div>
                  <Answered wish={wish} />
                </div>
              </WishRow>
            ))}
          </Rows>
        </Section>
      )}
      {answering?.how === 'tool' && <NameTool wish={answering.wish} onClose={() => setAnswering(null)} />}
      {answering?.how === 'no' && <SayNo wish={answering.wish} onClose={() => setAnswering(null)} />}
    </>
  );
}

type AnswerProps = { wish: Wish; onClose: () => void };

const answeredWords = ({ people }: Wish) => `${peopleWords(people)} will hear about it`;

function NameTool({ wish, onClose }: AnswerProps) {
  const decide = useMutation(api.wishes.decide);
  const tools = useQuery(api.tools.home);
  const { run, problem } = useRun();
  const [text, setText] = useState('');
  return (
    <Dialog title="Which tool does this?" onClose={onClose}>
      <p>“{wish.text}”</p>
      <Picker
        label="Find a tool"
        text={text}
        onText={setText}
        empty="No tool found. Add it first, then answer here."
        options={tools
          ?.filter((tool) => tool.status === 'active' && matches(text, tool.name, tool.description))
          .map((tool) => ({
            key: tool.id,
            mark: <ToolMark slug={tool.slug} name={tool.name} />,
            name: tool.name,
            meta: aboutTool(tool, tool.owner),
            onPick: () =>
              void run(async () => {
                await decide({ wishId: wish.id, answer: { type: 'added', toolId: tool.id } });
                notify(answeredWords(wish));
                onClose();
              }),
          }))}
      />
      <Problem>{problem}</Problem>
      <div className="flex flex-wrap items-center gap-3">
        <ButtonLink href="/tools/new">Add a new tool</ButtonLink>
        <span className="text-soft">They can then ask for access as usual.</span>
      </div>
    </Dialog>
  );
}

function SayNo({ wish, onClose }: AnswerProps) {
  const decide = useMutation(api.wishes.decide);
  const { run, ...state } = useRun();
  const [note, setNote] = useState('');
  const confirm = () =>
    run(async () => {
      await decide({ wishId: wish.id, answer: { type: 'declined', note } });
      notify(answeredWords(wish));
    });
  return (
    <ConfirmDialog
      title="Say no to this wish"
      confirm="Send"
      disabled={!note.trim()}
      onConfirm={confirm}
      onClose={onClose}
      {...state}
    >
      <p>“{wish.text}”</p>
      <TextArea
        label="Why not, or what to use instead?"
        value={note}
        onValueChange={setNote}
        maxLength={300}
        autoFocus
        required
      />
    </ConfirmDialog>
  );
}
