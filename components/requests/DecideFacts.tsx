'use client';

import { useViewer } from '@/components/shell/viewer';
import type { Level } from '@/convex/lib/access';
import { peopleWords } from '@/convex/lib/describe';
import { useNow } from '@/lib/useNow';
import { firstName, joinWords, whenWords } from '@/lib/words';
import { ForAsker } from './ForAsker';
import type { RequestDetails } from './RequestReason';

type Facts = NonNullable<RequestDetails['facts']>;

const MAX_QUOTED = 2;

function quoted(titles: string[]) {
  const shown = titles.slice(0, MAX_QUOTED).map((title) => `“${title}”`);
  const more = titles.length - shown.length;
  return joinWords(more > 0 ? [...shown, `${more} more`] : shown);
}

function beforeWords(before: Facts['before'], name: string, me: string, now: number) {
  if (!before) return `${name} has not asked for this tool before.`;
  const by = before.by === me ? 'You' : firstName(before.by ?? 'Someone');
  const when = whenWords(before.at, now);
  if (before.status === 'declined') return `${by} declined ${name} ${when}${before.note ? `: “${before.note}”` : '.'}`;
  if (before.once) return `${by} allowed ${name} one action ${when}.`;
  const what = before.level === 'look' ? 'opened it to look things up' : 'opened it';
  return `${by} ${what} for ${name} ${when}${before.isClosed ? '. It was closed again since' : ''}.`;
}

function othersWords({ team, have }: Facts) {
  if (!team)
    return have === 0
      ? 'Nobody else has this yet.'
      : `${peopleWords(have)} already ${have === 1 ? 'has' : 'have'} this.`;
  if (team.have > 0)
    return `${team.have} of ${team.others} others in ${team.name} already ${team.have === 1 ? 'has' : 'have'} this.`;
  return `Nobody else in ${team.name} has this.`;
}

export function protectionWords(checks: RequestDetails['checks'], level: Level, whose: string) {
  if (level === 'look') return 'With this, nothing can be changed.';
  const titles = (wanted: RequestDetails['checks'][number]['check']) =>
    checks.filter(({ check }) => check === wanted).map(({ title }) => title);
  const [always, ask, run, people] = [titles('always'), titles('ask'), titles('run'), titles('people')];
  const limit = titles('limit');
  return [
    always.length > 0 && `${quoted(always)} always needs ${whose} OK first.`,
    ask.length > 0 && `${quoted(ask)} needs ${whose} OK first, unless turned off.`,
    limit.length > 0 && `AI apps do ${quoted(limit)} alone up to the limit, above it the owner is asked each time.`,
    run.length > 0 && `AI apps do ${quoted(run)} without asking.`,
    people.length > 0 && `${quoted(people)} is for people only, not for AI apps.`,
  ]
    .filter(Boolean)
    .join(' ');
}

type DecideFactsProps = { request: RequestDetails; facts: Facts; level: Level | null; isGroup: boolean };

export function DecideFacts({ request, facts, level, isGroup }: DecideFactsProps) {
  const { me } = useViewer();
  const now = useNow();
  const name = firstName(request.person.name);
  const protection = level && protectionWords(request.checks, level, isGroup ? 'each person’s' : `${name}’s`);
  return (
    <ul aria-label="Good to know" className="grid list-disc gap-1 pl-4.5 marker:text-soft">
      {facts.isForAsker && (
        <li>
          <ForAsker person={request.person.name} />
        </li>
      )}
      <li className="wrap-anywhere">{beforeWords(facts.before, name, me.name, now)}</li>
      <li>{othersWords(facts)}</li>
      {protection && <li>{protection}</li>}
    </ul>
  );
}

type BeyondFactsProps = {
  request: RequestDetails;
  facts: Facts;
  lastDay: NonNullable<NonNullable<RequestDetails['beyond']>['lastDay']>;
};

export function BeyondFacts({ request, facts, lastDay }: BeyondFactsProps) {
  const { me } = useViewer();
  const now = useNow();
  const name = firstName(request.person.name);
  return (
    <ul aria-label="Good to know" className="grid list-disc gap-1 pl-4.5 marker:text-soft">
      {facts.isForAsker && (
        <li>
          <ForAsker person={request.person.name} />
        </li>
      )}
      <li>
        {lastDay.count === 0
          ? `Nothing else went out through ${name}’s AI apps in the last 24 hours.`
          : `${name}’s AI apps did this ${lastDay.count === 1 ? 'once' : `${lastDay.count} times`} in the last 24 hours, together ${lastDay.sum}.`}
      </li>
      <li className="wrap-anywhere">
        {facts.before ? beforeWords(facts.before, name, me.name, now) : `${name} has not asked you for one before.`}
      </li>
    </ul>
  );
}
