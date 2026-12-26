import type { ReactNode } from 'react';
import { firstName, isRole, lowerFirst, upperFirst } from '@/lib/words';
import { DoneIcon, LockIcon } from './icons';
import { AgentMark, PersonMark, ToolMark } from './marks';

export type ChainState = 'open' | 'waiting' | 'locked' | 'done';

type ChainProps = {
  person: string;
  agent: string;
  tool: { slug: string; name: string };
  owner: string;
  state: ChainState;
  result?: string;
  note?: string;
  viewer?: string;
  vertical?: boolean;
};

const lines = {
  locked: 'bg-ink [--drawn:calc(50%-1.6rem)]',
  waiting: 'bg-wait [--drawn:50%]',
  open: 'bg-ok [--drawn:100%]',
  done: 'bg-ok [--drawn:100%]',
} satisfies Record<ChainState, string>;

const across = {
  frame:
    'grid grid-cols-[4.5rem_minmax(1.5rem,1fr)_4.5rem_minmax(4rem,1.9fr)_4.5rem] grid-rows-[minmax(1.5rem,auto)_auto_auto] items-center gap-y-2',
  mark: 'row-start-2 justify-self-center',
  name: 'row-start-3 w-max max-w-24 justify-self-center self-start text-center leading-tight',
  link: 'row-start-2 -mx-2 h-12',
  first: 'col-start-2',
  second: 'col-start-4',
  line: 'inset-x-0 top-1/2 h-0.75 -translate-y-1/2',
  drawn: '[clip-path:inset(0_calc(100%-var(--drawn))_0_0_round_2px)]',
  dots: 'right-0 left-1/2 top-1/2 -translate-y-1/2 border-t-3',
  stub: 'top-1/2 right-0 h-0.75 w-[calc(50%-1.6rem)] -translate-y-1/2',
  note: 'col-start-3 col-end-6 row-start-1 self-end text-center',
};

const down: typeof across = {
  frame: 'grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-x-4',
  mark: 'col-start-1',
  name: 'col-start-2',
  link: 'col-start-1 my-1.5 h-full w-12 justify-self-center',
  first: 'min-h-7',
  second: 'min-h-20',
  line: 'inset-y-0 left-1/2 w-0.75 -translate-x-1/2',
  drawn: '[clip-path:inset(0_0_calc(100%-var(--drawn))_0_round_2px)]',
  dots: 'top-1/2 bottom-0 left-1/2 -translate-x-1/2 border-l-3',
  stub: 'bottom-0 left-1/2 h-[calc(50%-1.6rem)] w-0.75 -translate-x-1/2',
  note: 'col-start-2 row-start-4',
};

const places = {
  across: ['col-start-1', 'col-start-3', 'col-start-5'],
  down: ['row-start-1', 'row-start-3', 'row-start-5'],
};

const drawing = 'transition-[clip-path,background-color,opacity] duration-700 ease-out motion-reduce:transition-none';

function wordsOf({ person, agent, tool, owner, state, result, viewer }: ChainProps) {
  const named = (name: string) => {
    if (name === viewer) return 'you';
    return isRole(name) ? lowerFirst(name) : firstName(name);
  };
  const who = named(person);
  const app = isRole(agent) ? lowerFirst(agent) : agent;
  const decider = named(owner);
  const decides = `${decider} ${decider === 'you' ? 'decide' : 'decides'}`;
  const said = {
    locked: {
      note: upperFirst(decides),
      sentence: `${tool.name} is locked for ${who} and ${app}, and ${decides} who can use it.`,
    },
    waiting: {
      note: `Waiting for ${decider}`,
      sentence: `${upperFirst(app)} asked for ${tool.name} for ${who} and is waiting for ${decider}.`,
    },
    open: { note: '', sentence: `${upperFirst(who)} can use ${tool.name}, also through ${app}.` },
    done: {
      note: result ?? 'Done',
      sentence: `${upperFirst(app)} finished the job in ${tool.name} for ${who}: ${result ?? 'done'}.`,
    },
  };
  return { ...said[state], name: upperFirst(who) };
}

function Badge({ state, owner }: { state: ChainState; owner: string }) {
  const badges: Record<ChainState, ReactNode> = {
    locked: (
      <span className="grid size-8 place-items-center rounded-full border-[1.5px] border-edge text-ink">
        <LockIcon className="size-4" />
      </span>
    ),
    waiting: (
      <span className="grid rounded-full bg-raised ring-2 ring-wait">
        <PersonMark name={owner} />
      </span>
    ),
    open: null,
    done: (
      <span className="grid size-8 place-items-center rounded-full bg-ok text-onink">
        <DoneIcon className="size-4.5 stroke-2" />
      </span>
    ),
  };
  return (
    <span
      key={state}
      className="absolute inset-0 grid place-items-center transition-[scale,opacity] duration-300 motion-reduce:transition-none starting:scale-60 starting:opacity-0"
    >
      {badges[state]}
    </span>
  );
}

export function Chain(props: ChainProps) {
  const { person, agent, tool, owner, state, vertical = false } = props;
  const look = vertical ? down : across;
  const place = vertical ? places.down : places.across;
  const { note, sentence, name } = wordsOf(props);
  const isThrough = state === 'open' || state === 'done';
  const stops = [
    { name, mark: <PersonMark name={person} size="large" /> },
    { name: agent, mark: <AgentMark size="large" /> },
    { name: tool.name, mark: <ToolMark slug={tool.slug} name={tool.name} size="large" /> },
  ];
  return (
    <div role="img" aria-label={sentence} className={look.frame}>
      {stops.map((stop, index) => (
        <span key={index} className="contents">
          <span className={`${look.mark} ${place[index]}`}>{stop.mark}</span>
          <span className={`${look.name} ${place[index]} font-medium wrap-anywhere`}>{stop.name}</span>
        </span>
      ))}
      <span className={`relative block ${look.link} ${look.first}`}>
        <span className={`absolute rounded-full ${look.line} ${drawing} ${isThrough ? 'bg-ok' : 'bg-ink'}`} />
      </span>
      <span className={`relative block ${look.link} ${look.second}`}>
        <span
          className={`absolute border-dotted border-edge ${look.dots} ${drawing} ${state === 'waiting' ? '' : 'opacity-0'}`}
        />
        <span
          className={`absolute rounded-full bg-edge ${look.stub} ${drawing} ${state === 'locked' ? '' : 'opacity-0'}`}
        />
        <span className={`absolute ${look.line} ${look.drawn} ${drawing} ${lines[state]}`} />
        <Badge state={state} owner={owner} />
      </span>
      <span
        key={`${state} ${props.note ?? note}`}
        className={`${look.note} font-medium text-balance transition-opacity duration-500 motion-reduce:transition-none starting:opacity-0 ${state === 'done' ? 'text-ok' : 'text-ink'}`}
      >
        {props.note ?? note}
      </span>
    </div>
  );
}
