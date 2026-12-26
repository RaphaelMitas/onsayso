import { joinWords } from '@/lib/words';
import type { RequestDetails } from './RequestReason';

type GroupMembersProps = { group: RequestDetails['groups'][number]; team: string | null };

export function GroupMembers({ group, team }: GroupMembersProps) {
  const isMate = (member: { team: string | null }) => team !== null && member.team === team;
  const others = group.members.filter((member) => !isMate(member));
  const mates = group.members.filter(isMate);
  const hidden = group.size - group.members.length;
  return (
    <div role="status" className="grid gap-1.5 rounded-lg bg-fill px-3.5 py-2.5">
      {others.length > 0 && (
        <p>
          {team && <span className="font-semibold">{`Not in ${team}: `}</span>}
          {joinWords(others.map(({ name, team: other }) => (other ? `${name} (${other})` : name)))}
        </p>
      )}
      {mates.length > 0 && (
        <p>
          <span className="font-semibold">{team}: </span>
          {joinWords(mates.map(({ name }) => name))}
        </p>
      )}
      {hidden > 0 && <p className="text-soft">And {hidden} more.</p>}
    </div>
  );
}
