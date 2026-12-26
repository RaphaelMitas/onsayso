'use client';

import { usePaginatedQuery, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { AccessSheet } from '@/components/access/AccessSheet';
import { WithoutOwner } from '@/components/access/HandOver';
import { InvitePeople } from '@/components/access/InvitePeople';
import { useViewer } from '@/components/shell/viewer';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { SearchField } from '@/components/ui/Fields';
import { GroupMark, PersonMark, ToolMark } from '@/components/ui/marks';
import { BackLink, Missing, Page, PageLoading, RowsLoading } from '@/components/ui/Page';
import { Picker } from '@/components/ui/Picker';
import { Empty, Tag } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';
import type { Subject } from '@/convex/lib/access';
import { peopleWords, plural } from '@/convex/lib/describe';
import { matches } from '@/convex/lib/matching';
import { DEMO_STAR } from '@/lib/demoStar';
import { useInAddress } from '@/lib/useInAddress';
import { useIsWide } from '@/lib/useIsWide';
import { joinWords } from '@/lib/words';

const EVERYONE = 'everyone';

export default function AccessPage() {
  const { me } = useViewer();
  if (!me.isAdmin) {
    return (
      <Missing title="Only admins can open this page">
        If you run a tool, open it from your tools to see and change who can use it.
      </Missing>
    );
  }
  return <Access />;
}

function Access() {
  const params = useSearchParams();
  const wanted = params.get('who');
  const startsOnAll = params.get('tools') === 'all';
  const isWide = useIsWide();
  const personas = useQuery(api.demo.personas);
  const groups = useQuery(api.groups.list);
  const withoutOwner = useQuery(api.access.withoutOwner);
  const star = personas?.find(({ key }) => key === DEMO_STAR);
  const starFound = useQuery(api.people.search, star && !wanted && isWide ? { text: star.name } : 'skip');
  const isStarLoading = star && !wanted && isWide && !starFound;
  const who = wanted ?? (isWide ? (starFound?.[0]?.id ?? EVERYONE) : null);
  const group = groups?.find((candidate) => candidate.id === who);
  const person = useQuery(api.people.get, who && who !== EVERYONE && groups && !group ? { personId: who } : 'skip');
  if (!groups || !personas || isStarLoading) return <PageLoading title="Access" />;

  const picked: { subject: Subject; name: string } | null = person
    ? { subject: { type: 'person', id: person.id }, name: person.name }
    : group
      ? { subject: { type: 'group', id: group.id }, name: group.name }
      : who === EVERYONE
        ? { subject: { type: 'everyone' }, name: 'Everyone' }
        : null;

  return (
    <Page
      title="Access"
      tabTitle={wanted && picked ? `${picked.name}, Access` : undefined}
      intro="Who can use what, and why. Pick someone, then open or close tools for them."
      actions={<InvitePeople />}
      wide
    >
      <PickGroup groups={groups} />
      <div>
        {withoutOwner && (
          <div className={who === wanted && who ? 'max-md:hidden' : ''}>
            <WithoutOwner found={withoutOwner} />
          </div>
        )}
        <div className="grid items-start gap-x-10 md:grid-cols-[16rem_minmax(0,1fr)]">
          <div className={who ? 'max-md:hidden' : ''}>
            <Finder who={who} groups={groups} />
          </div>
          {picked && (
            <div className="min-w-0">
              <div className="md:hidden">
                <BackLink href="/access" label="Find someone else" />
              </div>
              <AccessSheet
                key={`${who} ${startsOnAll}`}
                subject={picked.subject}
                name={picked.name}
                person={person ?? undefined}
                isPicked={who === wanted}
                startsOnAll={startsOnAll}
              />
            </div>
          )}
          {who &&
            !picked &&
            (person === undefined ? <RowsLoading /> : <Empty>This person or group is not here any more.</Empty>)}
        </div>
      </div>
    </Page>
  );
}

function PickGroup({ groups }: Pick<FinderProps, 'groups'>) {
  const [open, setOpen] = useInAddress('do', 'open');
  const [text, setText] = useState('');
  if (!open) return null;
  const everyone = { id: EVERYONE, name: 'Everyone', size: null };
  return (
    <Dialog title="Which group gets a tool?" onClose={() => setOpen(false)}>
      <Picker
        label="Find a group"
        text={text}
        onText={setText}
        empty={`Nothing matches “${text.trim()}”.`}
        options={[everyone, ...groups]
          .filter(({ name }) => matches(text, name))
          .map(({ id, name, size }) => ({
            key: id,
            mark: <GroupMark />,
            name,
            meta: size === null ? 'The whole company' : peopleWords(size),
            href: `/access?who=${id}&tools=all`,
          }))}
      />
    </Dialog>
  );
}

type FoundPerson = FunctionReturnType<typeof api.people.page>['page'][number];
type FinderProps = { who: string | null; groups: FunctionReturnType<typeof api.groups.list> };

const PEOPLE_AT_ONCE = 40;
const FEW_GROUPS = 8;

function Finder({ who, groups }: FinderProps) {
  const [text, setText] = useState('');
  const [isEveryGroup, setIsEveryGroup] = useState(false);
  const words = text.trim();
  const tools = useQuery(api.tools.home, words ? {} : 'skip')?.filter(({ name }) => matches(words, name)) ?? [];
  const holding = useQuery(api.groups.holding, words ? { text } : 'skip') ?? [];
  const people = usePaginatedQuery(api.people.page, { text }, { initialNumItems: PEOPLE_AT_ONCE });
  const foundGroups = groups
    .map((group) => ({ ...group, found: holding.find(({ groupId }) => groupId === group.id)?.names ?? [] }))
    .filter((group) => matches(words, group.name) || group.found.length > 0);
  const namedGroups = foundGroups.filter((group) => matches(words, group.name));
  const theirGroups = foundGroups.filter((group) => !matches(words, group.name));
  const isCut = !isEveryGroup && namedGroups.length > FEW_GROUPS + 1;
  const shownGroups = isCut ? namedGroups.slice(0, FEW_GROUPS) : namedGroups;
  const everyone = matches(words, 'Everyone');
  const isLoading = people.status === 'LoadingFirstPage';
  const isEmpty = !everyone && foundGroups.length + people.results.length + tools.length === 0;
  const more = people.status === 'Exhausted' ? '' : 'More than ';
  const foundWords = isEmpty
    ? `Nothing matches “${words}”.`
    : [
        more + peopleWords(people.results.length),
        plural(foundGroups.length + Number(everyone), 'group', 'groups'),
        plural(tools.length, 'tool', 'tools'),
      ].join(', ');

  return (
    <div className="sticky top-4 grid max-h-[calc(100dvh-5rem)] grid-rows-[auto_minmax(0,1fr)] gap-3 max-md:static max-md:max-h-none">
      <SearchField label="Find a person, group or tool" value={text} onValueChange={setText} />
      <nav aria-label="People and groups" className="-mx-1 grid content-start gap-5 overflow-y-auto px-1 pb-2">
        {(everyone || shownGroups.length > 0) && (
          <FinderList title="Groups">
            {everyone && (
              <FinderItem
                href={`/access?who=${EVERYONE}`}
                current={who === EVERYONE}
                mark={<GroupMark size="small" />}
                name="Everyone"
              />
            )}
            {shownGroups.map((group) => (
              <GroupItem key={group.id} group={group} who={who} />
            ))}
            {isCut && (
              <li>
                <Button look="quiet" className="w-full justify-start! px-2!" onClick={() => setIsEveryGroup(true)}>
                  Show all {namedGroups.length} groups
                </Button>
              </li>
            )}
          </FinderList>
        )}
        {tools.length > 0 && (
          <FinderList title="Tools">
            {tools.map((tool) => (
              <FinderItem
                key={tool.slug}
                href={`/tools/${tool.slug}?tab=people`}
                current={false}
                mark={<ToolMark slug={tool.slug} name={tool.name} size="small" />}
                name={tool.name}
              />
            ))}
          </FinderList>
        )}
        {people.results.length > 0 && (
          <FinderList title="People">
            {people.results.map((person) => (
              <FinderItem
                key={person.id}
                href={`/access?who=${person.id}`}
                current={who === person.id}
                mark={<PersonMark name={person.name} size="small" />}
                name={person.name}
                detail={words ? [person.team, person.email].filter(Boolean).join(', ') : undefined}
                tag={tagOf(person)}
              />
            ))}
            {people.status !== 'Exhausted' && (
              <li>
                <Button
                  look="quiet"
                  className="w-full justify-start! px-2!"
                  pending={people.status !== 'CanLoadMore'}
                  onClick={() => people.loadMore(PEOPLE_AT_ONCE)}
                >
                  Show more people
                </Button>
              </li>
            )}
          </FinderList>
        )}
        {theirGroups.length > 0 && (
          <FinderList title="Groups they are in">
            {theirGroups.map((group) => (
              <GroupItem key={group.id} group={group} who={who} detail={`with ${joinWords(group.found.slice(0, 3))}`} />
            ))}
          </FinderList>
        )}
        {isEmpty && !isLoading && <p className="px-2 text-soft">{foundWords}</p>}
      </nav>
      <p role="status" className="sr-only">
        {words && !isLoading && foundWords}
      </p>
    </div>
  );
}

type GroupItemProps = { group: FinderProps['groups'][number]; who: string | null; detail?: string };

function GroupItem({ group, who, detail }: GroupItemProps) {
  return (
    <FinderItem
      href={`/access?who=${group.id}`}
      current={who === group.id}
      mark={<GroupMark size="small" />}
      name={group.name}
      detail={detail}
      note={String(group.size)}
      noteLabel={peopleWords(group.size)}
    />
  );
}

function tagOf({ status, signedIn, isAdmin }: FoundPerson) {
  if (status === 'suspended') return 'Paused';
  if (!signedIn) return 'Not signed in';
  return isAdmin ? 'Admin' : null;
}

function FinderList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="mb-1 px-2 text-xs font-semibold text-soft">{title}</h2>
      <ul className="grid gap-px">{children}</ul>
    </div>
  );
}

type FinderItemProps = {
  href: string;
  current: boolean;
  mark: ReactNode;
  name: string;
  detail?: string;
  note?: string;
  noteLabel?: string;
  tag?: string | null;
};

function FinderItem({ href, current, mark, name, detail, note, noteLabel, tag }: FinderItemProps) {
  return (
    <li>
      <Link
        href={href}
        aria-current={current ? 'page' : undefined}
        className="flex min-h-9 items-center gap-2.5 rounded-lg px-2 py-0.5 transition-colors hover:bg-fill focus-visible:-outline-offset-2 aria-[current=page]:bg-fill aria-[current=page]:font-semibold max-md:min-h-12 pointer-coarse:min-h-11"
      >
        {mark}
        <span className="min-w-0 flex-1">
          <span className="block truncate">{name}</span>
          {detail && <span className="block truncate text-xs font-normal text-soft">{detail}</span>}
        </span>
        {tag && <Tag>{tag}</Tag>}
        {note && (
          <span aria-label={noteLabel} className="text-soft tabular-nums">
            {note}
          </span>
        )}
      </Link>
    </li>
  );
}
