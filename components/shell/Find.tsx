'use client';

import { Button } from '@ui-sdk/react/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandList,
} from '@ui-sdk/react/command';
import { useShortcut, useShortcutHint } from '@ui-sdk/react/shortcuts';
import { useQuery } from 'convex/react';
import { useRouter } from 'next/navigation';
import type { ComponentType, ReactNode } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { scoreOf, termsOf } from '@/convex/lib/ownWords';
import { firstName, levelLabel } from '@/lib/words';
import { Dialog } from '../ui/Dialog';
import { searchClass, SearchMark } from '../ui/Fields';
import { AccessIcon, GroupsIcon, NextIcon, PauseIcon, PersonIcon, PlusIcon, SearchIcon } from '../ui/icons';
import { GroupMark, PersonMark, ToolMark } from '../ui/marks';
import type { PickerOption } from '../ui/Picker';
import { countFound, PickerItem } from '../ui/Picker';
import { useViewer } from './viewer';

const KEYS = 'mod+k';
const LABEL = 'Search tools, people, pages';

type Icon = ComponentType<{ className?: string }>;
type Page = { href: string; label: string; icon: Icon };
type Place = Page & { words?: string; meta?: string };

const forAdmins: Place[] = [
  {
    href: '/access?who=everyone',
    label: 'Open a tool for a group',
    icon: AccessIcon,
    words: 'give access allow permission team person everyone',
  },
  { href: '/access', label: 'Invite people', icon: PersonIcon, words: 'add new colleague employee join' },
  {
    href: '/settings#ai-apps',
    label: 'Pause all AI apps',
    icon: PauseIcon,
    words: 'stop agents switch off emergency kill block',
  },
];

const forEveryone: Place[] = [
  { href: '/groups', label: 'Make a group', icon: GroupsIcon, words: 'new create team' },
  {
    href: '/tools/new',
    label: 'I need a tool we don’t have',
    icon: PlusIcon,
    words: 'suggest add missing new app wish',
  },
];

const requestWords = {
  waiting: 'Waiting',
  approved: 'Opened',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
};

export function FindButton({ pages }: { pages: Page[] }) {
  const [open, setOpen] = useState(false);
  const { text, ariaKeyshortcuts } = useShortcutHint(KEYS);
  useShortcut(KEYS, () => setOpen(true), { description: LABEL });
  return (
    <>
      <Button
        aria-keyshortcuts={ariaKeyshortcuts}
        onClick={() => setOpen(true)}
        className="flex min-h-9 items-center gap-2 rounded-lg border border-edge bg-raised px-2.5 text-soft transition-colors hover:border-soft hover:text-ink"
      >
        <SearchIcon className="size-4" />
        <span className="flex-1 text-left">Search</span>
        <kbd aria-hidden="true" className="font-sans text-xs">
          {text}
        </kbd>
      </Button>
      {open && <Finder pages={pages} onClose={() => setOpen(false)} />}
    </>
  );
}

export function FindTab({ pages, className }: { pages: Page[]; className: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button aria-haspopup="dialog" onClick={() => setOpen(true)} className={className}>
        <SearchIcon className="size-5.5" />
        Search
      </Button>
      {open && <Finder pages={pages} onClose={() => setOpen(false)} />}
    </>
  );
}

function IconTile({ icon: Icon }: { icon: Icon }) {
  return (
    <span aria-hidden="true" className="grid size-6 flex-none place-items-center text-soft">
      <Icon />
    </span>
  );
}

type Section = { title: string; options: PickerOption[] };

function useSections(pages: Page[], text: string, onGo: () => void) {
  const { me } = useViewer();
  const router = useRouter();
  const [found, setFound] = useState<{ text: string; items: ReturnType<typeof useFound> }>({
    text: '',
    items: undefined,
  });
  const latest = useFound(text);
  if (latest && found.items !== latest) setFound({ text, items: latest });

  const option = (key: string, href: string, name: string, mark: ReactNode, meta?: string): PickerOption => ({
    key,
    name,
    mark,
    meta,
    onPick: () => {
      onGo();
      router.push(href);
    },
  });
  const terms = termsOf(text);
  const placeOptions = (places: Place[]) =>
    places
      .filter(
        ({ label, words = '' }) => terms.length === 0 || scoreOf(terms, [{ text: `${label} ${words}`, weight: 1 }]),
      )
      .map(({ href, label, icon, meta }) => option(`${href} ${label}`, href, label, <IconTile icon={icon} />, meta));

  const { tools = [], actions = [], groups = [], people = [], requests = [] } = (terms.length > 0 && found.items) || {};
  const sections: Section[] = [
    {
      title: 'Tools',
      options: tools.map(({ slug, name, level, owner }) =>
        option(
          `tool ${slug}`,
          `/tools/${slug}`,
          name,
          <ToolMark slug={slug} name={name} size="small" />,
          level ? levelLabel[level] : `Locked. ${firstName(owner ?? 'The owner')} decides who gets it.`,
        ),
      ),
    },
    {
      title: 'Things you can do',
      options: [
        ...tools
          .filter(({ level }) => !level)
          .map(({ slug, name }) =>
            option(`ask ${slug}`, `/tools/${slug}?ask=yes`, `Ask for ${name}`, <IconTile icon={AccessIcon} />),
          ),
        ...tools
          .filter(({ runs }) => runs)
          .map(({ slug, name }) =>
            option(
              `who ${slug}`,
              `/tools/${slug}?tab=people`,
              `Choose who can use ${name}`,
              <IconTile icon={AccessIcon} />,
            ),
          ),
        ...actions.map(({ id, title, tool }) =>
          option(
            `action ${id}`,
            `/tools/${tool.slug}`,
            title,
            <ToolMark slug={tool.slug} name={tool.name} size="small" />,
            `In ${tool.name}`,
          ),
        ),
        ...placeOptions([...(me.isAdmin ? forAdmins : []), ...forEveryone]),
      ],
    },
    {
      title: 'Requests',
      options: requests.map(({ id, person, tool, status }) =>
        option(
          `request ${id}`,
          `/requests/${id}`,
          person ? `${person} wants ${tool}` : `Your request for ${tool}`,
          <IconTile icon={NextIcon} />,
          requestWords[status],
        ),
      ),
    },
    {
      title: 'People',
      options: people.map(({ id, name, team }) =>
        option(`person ${id}`, `/access?who=${id}`, name, <PersonMark name={name} size="small" />, team ?? undefined),
      ),
    },
    {
      title: 'Groups',
      options: groups.map(({ id, name }) => option(`group ${id}`, `/groups/${id}`, name, <GroupMark size="small" />)),
    },
    { title: 'Pages', options: placeOptions(pages) },
  ];
  return { sections: sections.filter(({ options }) => options.length > 0), isLoading: found.text !== text };
}

function useFound(text: string) {
  return useQuery(api.find.everything, { text });
}

function Finder({ pages, onClose }: { pages: Page[]; onClose: () => void }) {
  const [text, setText] = useState('');
  const { sections, isLoading } = useSections(pages, text, onClose);
  return (
    <Dialog title="Search" opensKeyboard onClose={onClose}>
      <Command
        query={text}
        onQueryChange={(next) => setText(next)}
        filter={false}
        autoHighlight={text !== ''}
        status={isLoading ? 'loading' : 'idle'}
        announcement={countFound}
        className="grid gap-2"
      >
        <div className="relative">
          <SearchMark />
          <CommandInput aria-label={LABEL} placeholder={LABEL} className={searchClass} />
        </div>
        <div className="-mx-2 h-[min(24rem,52dvh)] overflow-y-auto">
          {!isLoading && (
            <CommandEmpty className="text-soft not-empty:p-3">
              Nothing found. Try another word, for example what you want to do.
            </CommandEmpty>
          )}
          <CommandList aria-label="Results">
            {sections.map(({ title, options }) => (
              <CommandGroup key={title} className="pb-2 [&_[role=option]]:rounded-lg">
                <CommandGroupLabel className="px-3 pt-2 pb-1 text-xs font-semibold text-soft">
                  {title}
                </CommandGroupLabel>
                {options.map((option) => (
                  <PickerItem key={option.key} option={option} />
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </div>
      </Command>
    </Dialog>
  );
}
