import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { peopleWords, plural } from '@/convex/lib/describe';
import { joinWords } from '@/lib/words';
import { ButtonLink } from '../ui/Button';
import { Row, Rows } from '../ui/Rows';

type Needs = FunctionReturnType<typeof api.overview.week>['needs'];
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

function tasksIn(needs: Needs): Task[] {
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
    ...(needs.stuckRequests > 0
      ? [
          {
            key: 'requests',
            title: plural(needs.stuckRequests, 'request is stuck', 'requests are stuck'),
            detail: 'The owner is away or has not answered for a working day.',
            button: 'Answer',
            href: '/requests',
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
            href: `/access?who=${needs.invited[0].id}`,
          },
        ]
      : []),
    ...(needs.wishes > 0
      ? [
          {
            key: 'wishes',
            title: `${plural(needs.wishes, 'wish', 'wishes')} for a tool you don’t have yet`,
            button: 'Answer',
            href: '/tools/new',
          },
        ]
      : []),
  ];
}

export function NeedsYou({ needs }: { needs: Needs }) {
  const tasks = tasksIn(needs);
  if (tasks.length === 0) {
    return (
      <p className="border-y border-line py-5">
        <span className="font-medium">Nothing needs you right now.</span>{' '}
        <span className="text-soft">
          No stuck requests, every tool and group has someone active, and nobody you invited has been missing for more
          than three days.
        </span>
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
