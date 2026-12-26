import type { FunctionReturnType } from 'convex/server';
import type { ReactNode } from 'react';
import { useState } from 'react';
import type { api } from '@/convex/_generated/api';
import type { Level } from '@/convex/lib/access';
import { firstName } from '@/lib/words';
import { Button } from '../ui/Button';
import { GroupMark, PersonMark, ToolMark } from '../ui/marks';

type Explained = FunctionReturnType<typeof api.access.explain>;
type Node = { key: string; mark: ReactNode; name: string };
type Edge = { from: number; to: number; level: Level };

const ROW = 46;
const SHOWN = 10;

const centre = (index: number, count: number, height: number) => (height * (index + 0.5)) / count;

export function AccessMap({ explained }: { explained: Explained }) {
  const [isWhole, setIsWhole] = useState(false);
  const { person } = explained;
  const reasons = explained.tools.flatMap((tool) => tool.reasons);
  const opensSomething = (name: string) => reasons.some((reason) => reason.name === name);
  const everyWay: Node[] = [
    ...(reasons.some((reason) => reason.type === 'everyone')
      ? [{ key: 'Everyone', mark: <GroupMark size="small" />, name: 'Everyone' }]
      : []),
    ...explained.groups
      .toSorted((a, b) => Number(opensSomething(b.name)) - Number(opensSomething(a.name)))
      .map((group) => ({ key: group.name, mark: <GroupMark size="small" />, name: group.name })),
    ...(reasons.some((reason) => reason.type === 'person')
      ? [
          {
            key: person.name,
            mark: <PersonMark name={person.name} size="small" />,
            name: `Only ${firstName(person.name)}`,
          },
        ]
      : []),
  ];
  const order = (tool: Explained['tools'][number]) =>
    Math.max(...tool.reasons.map((reason) => everyWay.findIndex((node) => node.key === reason.name)));
  const sorted = explained.tools.toSorted((a, b) => order(b) - order(a));
  const isLong = sorted.length > SHOWN || everyWay.length > SHOWN;
  const tools = isWhole ? sorted : sorted.slice(0, SHOWN);
  const isShown = ({ key }: Node) => tools.some((tool) => tool.reasons.some((reason) => reason.name === key));
  const ways = isWhole || !isLong ? everyWay : everyWay.filter(isShown);

  return (
    <figure className="grid gap-3">
      <div aria-hidden="true" className="max-md:hidden">
        <WideMap person={person.name} ways={ways} tools={tools} />
      </div>
      <TallMap person={person.name} ways={ways} tools={tools} />
      <figcaption className="flex flex-wrap items-center justify-between gap-2 text-soft">
        Solid line: look up and change. Dashed line: look up only.
        {isLong && (
          <Button onClick={() => setIsWhole(!isWhole)} aria-expanded={isWhole}>
            {isWhole ? 'Show less' : `Show all ${sorted.length} tools and ${everyWay.length} ways to them`}
          </Button>
        )}
      </figcaption>
    </figure>
  );
}

type MapProps = { person: string; ways: Node[]; tools: Explained['tools'] };

function WideMap({ person, ways, tools }: MapProps) {
  const personNode: Node = { key: 'person', mark: <PersonMark name={person} size="small" />, name: person };
  const columnOf = (name: string) => ways.findIndex((node) => node.key === name);
  const sorted = tools.toSorted(
    (a, b) =>
      Math.min(...a.reasons.map(({ name }) => columnOf(name))) -
      Math.min(...b.reasons.map(({ name }) => columnOf(name))),
  );
  const right = sorted.map((tool) => ({
    key: tool.slug,
    mark: <ToolMark slug={tool.slug} name={tool.name} size="small" />,
    name: tool.name,
  }));
  const height = Math.max(ways.length, right.length) * ROW;
  const toWays = ways.map((_, index): Edge => ({ from: 0, to: index, level: 'change' }));
  const toTools = sorted.flatMap((tool, to) =>
    tool.reasons.map((reason) => ({ from: columnOf(reason.name), to, level: reason.level })),
  );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_3.5rem_minmax(0,1fr)_3.5rem_minmax(0,1fr)]">
      <Column title="Person" nodes={[personNode]} height={height} />
      <Lines edges={toWays} from={1} to={ways.length} height={height} />
      <Column title="Groups" nodes={ways} height={height} />
      <Lines edges={toTools} from={ways.length} to={right.length} height={height} />
      <Column title="Tools" nodes={right} height={height} />
    </div>
  );
}

function TallMap({ person, ways, tools }: MapProps) {
  return (
    <div className="md:hidden">
      <NodeBox mark={<PersonMark name={person} size="small" />} name={person} />
      <ul aria-label={`What opens tools for ${person}`} className="ml-5">
        {ways.map((way) => {
          const opened = tools.flatMap((tool) => {
            const reason = tool.reasons.find(({ name }) => name === way.key);
            return reason ? [{ ...tool, level: reason.level }] : [];
          });
          return (
            <Branch key={way.key}>
              <NodeBox mark={way.mark} name={way.name} />
              {opened.length > 0 ? (
                <ul className="ml-5">
                  {opened.map((tool) => (
                    <Branch key={tool.slug} isDashed={tool.level === 'look'}>
                      <NodeBox mark={<ToolMark slug={tool.slug} name={tool.name} size="small" />} name={tool.name} />
                      <span className="sr-only">{tool.level === 'look' ? 'look up only' : 'look up and change'}</span>
                    </Branch>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 ml-5 text-soft">Opens nothing</p>
              )}
            </Branch>
          );
        })}
      </ul>
    </div>
  );
}

function Branch({ isDashed = false, children }: { isDashed?: boolean; children: ReactNode }) {
  return (
    <li className="relative pt-2 pl-5 before:absolute before:top-0 before:bottom-0 before:left-0 before:border-l-[1.5px] before:border-ink last:before:bottom-auto last:before:h-6.5">
      <span
        aria-hidden="true"
        className={`absolute top-6.5 left-0 w-5 border-t-[1.5px] border-ink ${isDashed ? 'border-dashed' : ''}`}
      />
      {children}
    </li>
  );
}

function NodeBox({ mark, name }: { mark: ReactNode; name: string }) {
  return (
    <div className="flex h-9 items-center gap-2 rounded-lg border border-edge bg-raised px-2 font-medium">
      {mark}
      <span className="truncate">{name}</span>
    </div>
  );
}

function Column({ title, nodes, height }: { title: string; nodes: Node[]; height: number }) {
  return (
    <div>
      <div className="mb-1 text-soft">{title}</div>
      <div className="flex flex-col justify-around" style={{ height }}>
        {nodes.map((node) => (
          <NodeBox key={node.key} mark={node.mark} name={node.name} />
        ))}
      </div>
    </div>
  );
}

function Lines({ edges, from, to, height }: { edges: Edge[]; from: number; to: number; height: number }) {
  return (
    <svg
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      className="mt-auto w-full stroke-ink"
      style={{ height }}
    >
      {edges.map((edge) => {
        const start = centre(edge.from, from, height);
        const end = centre(edge.to, to, height);
        return (
          <path
            key={`${edge.from}-${edge.to}`}
            d={`M0 ${start}C50 ${start} 50 ${end} 100 ${end}`}
            fill="none"
            strokeWidth="1.5"
            strokeDasharray={edge.level === 'look' ? '5 4' : undefined}
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
    </svg>
  );
}
