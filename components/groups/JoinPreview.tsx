import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { peopleWords } from '@/convex/lib/describe';
import { firstName, joinWords, levelLabel } from '@/lib/words';
import { ToolMark } from '../ui/marks';
import { RowsLoading } from '../ui/Page';
import type { PickedPerson } from '../ui/PersonPicker';
import { Row, Rows } from '../ui/Rows';

export function JoinPreview({ groupId, people }: { groupId: Id<'groups'>; people: PickedPerson[] }) {
  const gains = useQuery(api.groups.previewJoin, { groupId, personIds: people.map(({ id }) => id) });
  if (!gains) return <RowsLoading count={1} />;
  const who = people.length === 1 ? firstName(people[0].name) : 'They';
  const told = [...new Set(gains.flatMap(({ owner }) => (owner ? [firstName(owner)] : [])))];
  if (gains.length === 0) {
    return (
      <p>
        This opens nothing new right now. When the group gets a tool later, {people.length === 1 ? who : 'they'} will
        get it too.
      </p>
    );
  }
  return (
    <div className="grid gap-2">
      <p>{who} will get:</p>
      <Rows>
        {gains.map((gain) => (
          <Row
            key={gain.slug}
            mark={<ToolMark slug={gain.slug} name={gain.name} />}
            title={gain.name}
            meta={
              gain.people === people.length
                ? levelLabel[gain.level]
                : `${levelLabel[gain.level]}, new for ${peopleWords(gain.people)}`
            }
          />
        ))}
      </Rows>
      {told.length > 0 && <p className="text-soft">{joinWords(told)} will be told.</p>}
    </div>
  );
}
