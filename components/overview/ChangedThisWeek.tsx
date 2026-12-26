import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { asSentence } from '@/lib/words';
import { Empty, Row, Rows } from '../ui/Rows';

type Changed = FunctionReturnType<typeof api.overview.week>['changed'];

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

function latestWords({ count, latest, about }: Changed[number]) {
  const times = count === 1 ? 'Once' : plural(count, 'time', 'times');
  if (!latest) return times;
  const place = about && !latest.includes(about) ? ` (${about})` : '';
  return `${times}. ${count === 1 ? '' : 'Latest: '}${asSentence(`${latest}${place}`)}`;
}

export function ChangedThisWeek({ changed }: { changed: Changed }) {
  if (changed.length === 0) return <Empty>Nothing changed in the last seven days.</Empty>;
  return (
    <Rows label="Changed this week">
      {changed.map((each) => (
        <Row key={each.topic} title={words[each.topic]} meta={latestWords(each)} href="/changes" />
      ))}
    </Rows>
  );
}
