import type { ReactNode } from 'react';
import { firstName, isRole, lowerFirst, upperFirst } from '@/lib/words';
import { CloseIcon, DoneIcon, LockIcon } from './icons';
import { AgentMark, PersonMark, ToolMark } from './marks';

export type ChainState = 'locked' | 'waiting' | 'asked' | 'open' | 'confirm' | 'done' | 'unsure' | 'stopped';

type ChainProps = {
  person: string;
  agent: string | null;
  tool: { slug: string; name: string };
  owner?: string;
  state: ChainState;
  result?: string;
  note?: string;
  viewer?: string;
};

type Look = { line: string; rest: 'dots' | 'stub' | null; stub?: string; note: string };

const half = '[--drawn:50%]';
const toBadge = '[--drawn:calc(50%-1.6rem)]';
const whole = '[--drawn:100%]';

const looks: Record<ChainState, Look> = {
  locked: { line: `bg-ink ${toBadge}`, rest: 'stub', stub: 'bg-edge', note: 'text-ink' },
  waiting: { line: `bg-wait ${half}`, rest: 'dots', note: 'text-ink' },
  asked: { line: `bg-wait ${half}`, rest: 'dots', note: 'text-ink' },
  confirm: { line: `bg-wait ${half}`, rest: 'dots', note: 'text-ink' },
  unsure: { line: `bg-wait ${half}`, rest: 'dots', note: 'text-ink' },
  open: { line: `bg-ok ${whole}`, rest: null, note: 'text-ink' },
  done: { line: `bg-ok ${whole}`, rest: null, note: 'text-ok' },
  stopped: { line: `bg-no ${toBadge}`, rest: 'stub', stub: 'bg-no', note: 'text-no' },
};

const throughApp = {
  frame:
    'grid-cols-[4.5rem_minmax(1.5rem,1fr)_4.5rem_minmax(4rem,1.9fr)_4.5rem] sm:grid-cols-[6rem_minmax(1.5rem,1fr)_6rem_minmax(4rem,1.9fr)_6rem]',
  stops: ['col-start-1', 'col-start-3', 'col-start-5'],
  way: 'col-start-4',
  note: 'col-start-3 col-end-6',
};

const direct = {
  frame: 'grid-cols-[4.5rem_minmax(4rem,1fr)_4.5rem] sm:grid-cols-[6rem_minmax(4rem,1fr)_6rem] max-w-md',
  stops: ['col-start-1', 'col-start-3'],
  way: 'col-start-2',
  note: 'col-span-full',
};

const link = 'relative row-start-2 -mx-2 block h-12 sm:-mx-5';
const line = 'absolute top-1/2 h-0.75 -translate-y-1/2 rounded-full';
const drawing = 'transition-[clip-path,background-color,opacity] duration-700 ease-out motion-reduce:transition-none';

function wordsOf({ person, agent, tool, owner = 'The owner', state, result, viewer }: ChainProps) {
  const named = (name: string) => {
    if (name === viewer) return 'you';
    return isRole(name) ? lowerFirst(name) : firstName(name);
  };
  const who = named(person);
  const app = agent && (isRole(agent) ? lowerFirst(agent) : agent);
  const actor = upperFirst(app ?? who);
  const forWho = app ? ` for ${who}` : '';
  const both = app ? `${who} and ${app}` : who;
  const decider = named(owner);
  const decides = `${decider} ${decider === 'you' ? 'decide' : 'decides'}`;
  const whose = who === 'you' ? 'your' : `${who}’s`;
  const ok = `${whose} OK`;
  const said = {
    locked: {
      note: upperFirst(decides),
      sentence: `${tool.name} is locked for ${both}, and ${decides} who can use it.`,
    },
    waiting: {
      note: `Waiting for ${decider}`,
      sentence: `${actor} asked for ${tool.name}${forWho} and ${actor === 'You' ? 'are' : 'is'} waiting for ${decider}.`,
    },
    asked: {
      note: `Waiting for ${whose} answer`,
      sentence: `${actor} asked for ${tool.name}${forWho}, and ${decider} is waiting for ${whose} answer.`,
    },
    open: { note: '', sentence: `${upperFirst(who)} can use ${tool.name}${app ? `, also through ${app}` : ''}.` },
    confirm: {
      note: `Waiting for ${ok}`,
      sentence: `${actor} wants to change something in ${tool.name} and is waiting for ${ok}.`,
    },
    done: {
      note: result ?? 'Done',
      sentence: `${actor} finished the job in ${tool.name}${forWho}: ${result ?? 'done'}.`,
    },
    unsure: {
      note: 'Not clear if it worked',
      sentence: `It is not clear if the job in ${tool.name} for ${who} worked.`,
    },
    stopped: { note: `${upperFirst(decider)} declined`, sentence: `The way to ${tool.name} is broken for ${both}` },
  } satisfies Record<ChainState, { note: string; sentence: string }>;
  return { ...said[state], name: upperFirst(who) };
}

function Disc({ look, children }: { look: string; children: ReactNode }) {
  return <span className={`grid size-8 place-items-center rounded-full ${look}`}>{children}</span>;
}

function WaitsFor({ name }: { name: string }) {
  return (
    <span className="grid rounded-full bg-raised ring-2 ring-wait">
      <PersonMark name={name} />
    </span>
  );
}

function Badge({ state, person, owner = 'The owner' }: Pick<ChainProps, 'state' | 'person' | 'owner'>) {
  const badges: Record<ChainState, ReactNode> = {
    locked: (
      <Disc look="border-[1.5px] border-edge text-ink">
        <LockIcon className="size-4" />
      </Disc>
    ),
    waiting: <WaitsFor name={owner} />,
    asked: <WaitsFor name={person} />,
    confirm: <WaitsFor name={person} />,
    unsure: <Disc look="border-2 border-wait bg-raised text-base font-semibold text-wait">?</Disc>,
    open: null,
    done: (
      <Disc look="bg-ok text-onink">
        <DoneIcon className="size-4.5 stroke-2" />
      </Disc>
    ),
    stopped: (
      <Disc look="bg-no text-onink">
        <CloseIcon className="size-4 stroke-2" />
      </Disc>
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
  const { person, agent, tool, owner, state } = props;
  const place = agent ? throughApp : direct;
  const look = looks[state];
  const { name, ...words } = wordsOf(props);
  const note = props.note ?? words.note;
  const sentence = state === 'stopped' ? `${words.sentence}: ${note}.` : words.sentence;
  const isThrough = state === 'open' || state === 'done';
  const stops = [
    { name, mark: <PersonMark name={person} size="large" /> },
    ...(agent ? [{ name: agent, mark: <AgentMark size="large" /> }] : []),
    { name: tool.name, mark: <ToolMark slug={tool.slug} name={tool.name} size="large" /> },
  ];
  return (
    <div
      role="img"
      aria-label={sentence}
      className={`grid grid-rows-[minmax(1.5rem,auto)_auto_auto] items-center gap-y-2 ${place.frame}`}
    >
      {stops.map((stop, index) => (
        <span key={index} className="contents">
          <span className={`row-start-2 justify-self-center ${place.stops[index]}`}>{stop.mark}</span>
          <span
            className={`row-start-3 self-start text-center leading-tight font-medium text-balance wrap-anywhere ${place.stops[index]}`}
          >
            {stop.name}
          </span>
        </span>
      ))}
      {agent && (
        <span className={`col-start-2 ${link}`}>
          <span className={`inset-x-0 ${line} ${drawing} ${isThrough ? 'bg-ok' : 'bg-ink'}`} />
        </span>
      )}
      <span className={`${place.way} ${link}`}>
        <span
          className={`absolute top-1/2 right-0 left-1/2 -translate-y-1/2 border-t-3 border-dotted border-edge ${drawing} ${look.rest === 'dots' ? '' : 'opacity-0'}`}
        />
        <span
          className={`right-0 w-[calc(50%-1.6rem)] ${line} ${drawing} ${look.stub ?? 'bg-edge'} ${look.rest === 'stub' ? '' : 'opacity-0'}`}
        />
        <span
          className={`inset-x-0 [clip-path:inset(0_calc(100%-var(--drawn))_0_0_round_2px)] ${line} ${drawing} ${look.line}`}
        />
        <Badge state={state} person={person} owner={owner} />
      </span>
      <span
        key={`${state} ${note}`}
        className={`row-start-1 self-end text-center font-medium text-balance transition-opacity duration-500 motion-reduce:transition-none starting:opacity-0 ${place.note} ${look.note}`}
      >
        {note}
      </span>
    </div>
  );
}
