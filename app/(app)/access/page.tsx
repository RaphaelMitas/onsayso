'use client';

import { useQuery } from 'convex/react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { AccessSheet } from '@/components/access/AccessSheet';
import { InvitePerson } from '@/components/access/InvitePerson';
import { useViewer } from '@/components/shell/viewer';
import { SearchField } from '@/components/ui/Fields';
import { GroupMark, PersonMark, ToolMark } from '@/components/ui/marks';
import { BackLink, Missing, Page, PageLoading } from '@/components/ui/Page';
import { Empty, Tag } from '@/components/ui/Rows';
import { api } from '@/convex/_generated/api';
import type { Subject } from '@/convex/lib/access';
import { peopleWords } from '@/convex/lib/describe';
import { DEMO_STAR } from '@/lib/demoStar';
import { useIsWide } from '@/lib/useIsWide';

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
  const wanted = useSearchParams().get('who');
  const isWide = useIsWide();
  const personas = useQuery(api.demo.personas);
  const people = useQuery(api.people.list);
  const groups = useQuery(api.groups.list);
  if (!people || !groups || !personas) return <PageLoading title="Access" />;

  const star = personas.find(({ key }) => key === DEMO_STAR);
  const shownFirst = people.find(({ name }) => name === star?.name)?.id ?? EVERYONE;
  const who = wanted ?? (isWide ? shownFirst : null);

  const person = people.find((candidate) => candidate.id === who);
  const group = groups.find((candidate) => candidate.id === who);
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
      intro="Who can use what, and why. Pick someone, then open or close tools for them."
      actions={<InvitePerson />}
      wide
    >
      <div className="grid items-start gap-x-10 md:grid-cols-[16rem_minmax(0,1fr)]">
        <div className={who ? 'max-md:hidden' : ''}>
          <Finder who={who} people={people} groups={groups} />
        </div>
        {picked && (
          <div className="min-w-0">
            <div className="md:hidden">
              <BackLink href="/access" label="Find someone else" />
            </div>
            <AccessSheet key={who} subject={picked.subject} name={picked.name} person={person} />
          </div>
        )}
        {who && !picked && <Empty>This person or group is not here any more.</Empty>}
      </div>
    </Page>
  );
}

type FinderProps = {
  who: string | null;
  people: NonNullable<ReturnType<typeof useQuery<typeof api.people.list>>>;
  groups: NonNullable<ReturnType<typeof useQuery<typeof api.groups.list>>>;
};

function Finder({ who, people, groups }: FinderProps) {
  const [text, setText] = useState('');
  const words = text.trim().toLowerCase();
  const matches = ({ name }: { name: string }) => name.toLowerCase().includes(words);
  const tools = useQuery(api.tools.home, words ? {} : 'skip')?.filter(matches) ?? [];
  const shownGroups = groups.filter(matches);
  const shownPeople = people.filter(matches);
  const everyone = matches({ name: 'Everyone' });

  return (
    <div className="sticky top-4 grid max-h-[calc(100dvh-5rem)] grid-rows-[auto_minmax(0,1fr)] gap-3 max-md:static max-md:max-h-none">
      <SearchField
        label="Find a person, group or tool"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <nav aria-label="People and groups" className="-mx-1 grid content-start gap-5 overflow-y-auto px-1 pb-2">
        {(everyone || shownGroups.length > 0) && (
          <FinderList title="Groups">
            {everyone && (
              <FinderItem
                href={`/access?who=${EVERYONE}`}
                current={who === EVERYONE}
                mark={<GroupMark size="small" />}
                name="Everyone"
                note={String(people.filter((person) => person.status === 'active').length)}
              />
            )}
            {shownGroups.map((group) => (
              <FinderItem
                key={group.id}
                href={`/access?who=${group.id}`}
                current={who === group.id}
                mark={<GroupMark size="small" />}
                name={group.name}
                note={String(group.size)}
                noteLabel={peopleWords(group.size)}
              />
            ))}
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
        {shownPeople.length > 0 && (
          <FinderList title="People">
            {shownPeople.map((person) => (
              <FinderItem
                key={person.id}
                href={`/access?who=${person.id}`}
                current={who === person.id}
                mark={<PersonMark name={person.name} size="small" />}
                name={person.name}
                tag={tagOf(person)}
              />
            ))}
          </FinderList>
        )}
        {!everyone && shownGroups.length + shownPeople.length + tools.length === 0 && (
          <p className="px-2 text-soft">Nothing matches “{text.trim()}”.</p>
        )}
      </nav>
    </div>
  );
}

function tagOf({ status, signedIn, isAdmin }: FinderProps['people'][number]) {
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
  note?: string;
  noteLabel?: string;
  tag?: string | null;
};

function FinderItem({ href, current, mark, name, note, noteLabel, tag }: FinderItemProps) {
  return (
    <li>
      <Link
        href={href}
        aria-current={current ? 'page' : undefined}
        className="flex min-h-9 items-center gap-2.5 rounded-lg px-2 transition-colors hover:bg-fill focus-visible:-outline-offset-2 aria-[current=page]:bg-fill aria-[current=page]:font-semibold max-md:min-h-12 pointer-coarse:min-h-11"
      >
        {mark}
        <span className="min-w-0 flex-1 truncate">{name}</span>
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
