import type { FunctionReturnType } from 'convex/server';
import type { ReactNode } from 'react';
import type { api } from '@/convex/_generated/api';
import type { Level } from '@/convex/lib/access';
import { firstName } from '@/lib/words';
import { GroupMark, PersonMark, ToolMark } from '../ui/marks';

type Explained = FunctionReturnType<typeof api.access.explain>;
type Node = { key: string; mark: ReactNode; name: string };
type Edge = { from: number; to: number; level: Level };

const ROW = 46;

const centre = (index: number, count: number, height: number) => (height * (index + 0.5)) / count;

export function AccessMap({ explained }: { explained: Explained }) {
  const { person, groups } = explained;
  const personNode: Node = { key: 'person', mark: <PersonMark name={person.name} size="small" />, name: person.name };
  const reasons = explained.tools.flatMap((tool) => tool.reasons);
  const middle: Node[] = [
    ...(reasons.some((reason) => reason.type === 'everyone')
      ? [{ key: 'Everyone', mark: <GroupMark size="small" />, name: 'Everyone' }]
      : []),
    ...groups.map((group) => ({ key: group.name, mark: <GroupMark size="small" />, name: group.name })),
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
  const columnOf = (name: string) => middle.findIndex((node) => node.key === name);
  const firstColumn = (tool: Explained['tools'][number]) =>
    Math.min(...tool.reasons.map((reason) => columnOf(reason.name)));
  const tools = explained.tools.toSorted((a, b) => firstColumn(a) - firstColumn(b));
  const right = tools.map((tool) => ({
    key: tool.slug,
    mark: <ToolMark slug={tool.slug} name={tool.name} size="small" />,
    name: tool.name,
  }));
  const height = Math.max(middle.length, right.length) * ROW;
  const toMiddle = middle.map((_, index): Edge => ({ from: 0, to: index, level: 'change' }));
  const toTools = tools.flatMap((tool, to) =>
    tool.reasons.map((reason) => ({
      from: columnOf(reason.name),
      to,
      level: reason.level,
    })),
  );

  return (
    <figure aria-hidden="true" className="max-md:hidden">
      <div className="grid grid-cols-[minmax(0,1fr)_3.5rem_minmax(0,1fr)_3.5rem_minmax(0,1fr)]">
        <Column title="Person" nodes={[personNode]} height={height} />
        <Lines edges={toMiddle} from={1} to={middle.length} height={height} />
        <Column title="Groups" nodes={middle} height={height} />
        <Lines edges={toTools} from={middle.length} to={right.length} height={height} />
        <Column title="Tools" nodes={right} height={height} />
      </div>
      <figcaption className="mt-2 text-soft">Solid line: look up and change. Dashed line: look up only.</figcaption>
    </figure>
  );
}

function Column({ title, nodes, height }: { title: string; nodes: Node[]; height: number }) {
  return (
    <div>
      <div className="mb-1 text-soft">{title}</div>
      <div className="flex flex-col justify-around" style={{ height }}>
        {nodes.map((node) => (
          <div
            key={node.key}
            className="flex h-9 items-center gap-2 rounded-lg border border-edge bg-raised px-2 font-medium"
          >
            {node.mark}
            <span className="truncate">{node.name}</span>
          </div>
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
