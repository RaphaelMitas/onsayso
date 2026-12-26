import Link from 'next/link';
import { aboutWords } from './changeWords';
import { DayList } from './Timeline';

type Change = {
  id: string;
  at: number;
  actor: string | null;
  person?: string | null;
  detail: string;
  tool?: { slug: string; name: string } | null;
  group?: string | null;
};

export function ChangeList({ changes }: { changes: Change[] }) {
  return (
    <DayList entries={changes.map((change) => ({ id: change.id, at: change.at, view: <Entry change={change} /> }))} />
  );
}

function Entry({ change: { actor, person, detail, tool, group } }: { change: Change }) {
  const isOwn = actor !== null && detail.startsWith(actor);
  return (
    <p className="wrap-anywhere">
      <span className="font-medium">{aboutWords(detail, person && person !== actor ? person : null)}</span>
      <span className="text-soft">
        {!isOwn && `, by ${actor ?? 'the app'}`}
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
