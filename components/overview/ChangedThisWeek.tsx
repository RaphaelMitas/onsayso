import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { asSentence } from '@/lib/words';
import { aboutWords } from '../activity/changeWords';
import { Empty, Row, Rows } from '../ui/Rows';

type Changed = FunctionReturnType<typeof api.overview.week>['changed'];

export const WEEK_DAYS = 7;

const words = {
  opened: 'Access was opened',
  closed: 'Access was closed',
  asked: 'People asked for something',
  answered: 'Requests were answered',
  groups: 'Groups changed',
  tools: 'Tools changed',
  people: 'Something changed for a person or their AI apps',
  records: 'Someone’s record was opened or asked for',
  settings: 'Settings changed',
} satisfies Record<Changed[number]['topic'], string>;

function latestWords({ count, latest, tool, group, person }: Changed[number]) {
  const times = count === 1 ? 'Once' : plural(count, 'time', 'times');
  if (!latest) return times;
  const where = tool ?? group;
  return `${times}. ${count === 1 ? '' : 'Latest: '}${asSentence(`${aboutWords(latest, person)}${where && !latest.includes(where) ? ` (${where})` : ''}`)}`;
}

export function ChangedThisWeek({ changed }: { changed: Changed }) {
  if (changed.length === 0) return <Empty>Nothing changed in the last seven days.</Empty>;
  return (
    <Rows label="Changed this week">
      {changed.map((each) => (
        <Row
          key={each.topic}
          title={words[each.topic]}
          meta={latestWords(each)}
          href={`/changes?days=${WEEK_DAYS}&kind=${each.topic}`}
        />
      ))}
    </Rows>
  );
}
