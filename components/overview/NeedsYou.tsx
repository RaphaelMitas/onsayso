import type { FunctionReturnType } from 'convex/server';
import Link from 'next/link';
import type { api } from '@/convex/_generated/api';
import { peopleWords, plural } from '@/convex/lib/describe';
import { firstName, joinWords } from '@/lib/words';
import type { Connector } from '../tools/isOnline';
import { ButtonLink } from '../ui/Button';
import { Row, Rows } from '../ui/Rows';

type Needs = FunctionReturnType<typeof api.overview.week>['needs'];
type Looped = FunctionReturnType<typeof api.loops.recent>;
type Waiting = {
  looped: Looped;
  requests: number;
  others: number;
  checks: number;
  agreements: number;
  offline: Connector[];
};
type Task = { key: string; title: string; detail?: string; button: string; href: string };

const SHOWN = 5;

function firstOf<T>(list: T[], task: (item: T) => Task, rest: (count: number) => Task) {
  const more = list.length - SHOWN;
  return [...list.slice(0, SHOWN).map(task), ...(more > 0 ? [rest(more)] : [])];
}

function namesIn(people: Needs['invited']) {
  const names = people.slice(0, SHOWN).map(({ name }) => name);
  return joinWords(people.length > SHOWN ? [...names, `${people.length - SHOWN} more`] : names);
}

function tasksIn(needs: Needs, waiting: Waiting): Task[] {
  return [
    ...(needs.agentsPaused
      ? [
          {
            key: 'paused',
            title: 'All AI apps are paused',
            detail: needs.agentsPaused,
            button: 'See the settings',
            href: '/settings',
          },
        ]
      : []),
    ...(needs.directory
      ? [
          {
            key: 'directory',
            title: 'The company directory has a problem',
            detail: needs.directory,
            button: 'See the settings',
            href: '/settings',
          },
        ]
      : []),
    ...waiting.offline.map(({ id, name, offers }) => ({
      key: id,
      title: `The connector ${name} is offline`,
      detail: `AI apps can’t use ${joinWords(offers.filter(({ added }) => added).map((offer) => offer.name))} until it runs again.`,
      button: 'Start it again',
      href: '/tools/new?office',
    })),
    ...waiting.looped.map(({ id, person, detail }) => ({
      key: id,
      title: person ? `${person.name}: ${detail}` : detail,
      detail: 'It looked stuck. Ask what it was doing. If it happens again, disconnect it.',
      button: person ? `See ${firstName(person.name)}` : 'See access',
      href: person ? `/access?who=${person.id}` : '/access',
    })),
    ...(waiting.requests > 0
      ? [
          {
            key: 'requests',
            title: plural(waiting.requests, 'request waits for you', 'requests wait for you'),
            detail:
              needs.stuckRequests > 0
                ? `${needs.stuckRequests} without an answer from the owner for a working day, or without an active owner.`
                : undefined,
            button: 'Answer',
            href: '/requests',
          },
        ]
      : needs.stuckRequests > 0
        ? [
            {
              key: 'requests',
              title: `${plural(needs.stuckRequests, 'request is', 'requests are')} stuck, and another admin has to answer`,
              button: 'See requests',
              href: '/requests',
            },
          ]
        : []),
    ...(waiting.checks > 0
      ? [
          {
            key: 'checks',
            title: `Your AI app wants to change something, ${waiting.checks} waiting for your OK`,
            button: 'Look',
            href: '/checks',
          },
        ]
      : []),
    ...(waiting.agreements > 0
      ? [
          {
            key: 'agreements',
            title: `${plural(waiting.agreements, 'question waits', 'questions wait')} for your agreement`,
            button: 'Look',
            href: '/agree',
          },
        ]
      : []),
    ...firstOf(
      needs.tools,
      ({ slug, name }) => ({
        key: slug,
        title: `${name} has no active owner`,
        detail: 'Until it has one, you answer its requests.',
        button: 'Choose an owner',
        href: `/tools/${slug}?tab=settings`,
      }),
      (count) => ({
        key: 'tools',
        title: `${plural(count, 'more tool has', 'more tools have')} no active owner`,
        button: 'See all tools',
        href: '/',
      }),
    ),
    ...firstOf(
      needs.groups,
      ({ id, name }) => ({
        key: id,
        title: `Nobody active runs the group ${name}`,
        button: 'Choose someone',
        href: `/groups/${id}`,
      }),
      (count) => ({
        key: 'groups',
        title: `Nobody active runs ${plural(count, 'more group', 'more groups')}`,
        button: 'See all groups',
        href: '/groups',
      }),
    ),
    ...(needs.invited.length > 0
      ? [
          {
            key: 'invited',
            title: `${peopleWords(needs.invited.length)} got an invitation but never signed in`,
            detail: `${namesIn(needs.invited)}. Send the message again, or pause them.`,
            button: 'See them',
            href: '/access/not-signed-in',
          },
        ]
      : []),
    ...(needs.wishes > 0
      ? [
          {
            key: 'wishes',
            title: `${plural(needs.wishes, 'wish', 'wishes')} for a tool you don’t have yet`,
            button: 'Answer',
            href: '/wishes',
          },
        ]
      : []),
  ];
}

export function NeedsYou({ needs, waiting }: { needs: Needs; waiting: Waiting }) {
  const tasks = tasksIn(needs, waiting);
  if (tasks.length === 0) {
    return (
      <p className="border-y border-line py-5">
        <span className="font-medium">Nothing needs you right now.</span>{' '}
        <span className="text-soft">
          No requests are waiting for you, every tool and group has someone active, and nobody you invited has been
          missing for more than three days.
        </span>
        {waiting.others > 0 && (
          <>
            {' '}
            <Link href="/requests" className="font-medium underline underline-offset-3">
              {plural(waiting.others, 'request waits for its owner', 'requests wait for their owners')}
            </Link>
            .
          </>
        )}
      </p>
    );
  }
  return (
    <Rows label="Needs you">
      {tasks.map(({ key, title, detail, button, href }) => (
        <Row
          key={key}
          title={title}
          meta={detail}
          aside={
            <ButtonLink href={href} aria-label={`${button}: ${title}`}>
              {button}
            </ButtonLink>
          }
        />
      ))}
    </Rows>
  );
}
