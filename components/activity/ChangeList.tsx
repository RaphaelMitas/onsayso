import Link from 'next/link';
import { DayList } from './Timeline';

type Change = {
  id: string;
  at: number;
  actor: string | null;
  detail: string;
  tool?: { slug: string; name: string } | null;
  group?: string | null;
};

export function ChangeList({ changes }: { changes: Change[] }) {
  return (
    <DayList entries={changes.map((change) => ({ id: change.id, at: change.at, view: <Entry change={change} /> }))} />
  );
}

function Entry({ change: { actor, detail, tool, group } }: { change: Change }) {
  const by = actor ?? 'The app';
  return (
    <p className="wrap-anywhere">
      <span className="font-medium">{detail}</span>
      <span className="text-soft">
        {!detail.startsWith(by) && ` · ${by}`}
        {tool && (
          <>
            {' · '}
            <Link href={`/tools/${tool.slug}`} className="underline decoration-edge underline-offset-3 hover:text-ink">
              {tool.name}
            </Link>
          </>
        )}
        {group && !detail.includes(group) && ` · ${group}`}
      </span>
    </p>
  );
}
