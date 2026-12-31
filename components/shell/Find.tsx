'use client';

import { Button } from '@ui-sdk/react/button';
import { Command, CommandGroup, CommandGroupLabel, CommandInput, CommandList } from '@ui-sdk/react/command';
import { useShortcut, useShortcutHint } from '@ui-sdk/react/shortcuts';
import { useQuery } from 'convex/react';
import type { ComponentType, ReactNode } from 'react';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { hasAll, scoreOf, termsOf, wordsOf } from '@/convex/lib/ownWords';
import { useLatest } from '@/lib/useLatest';
import { firstName, levelLabel } from '@/lib/words';
import { Dialog, endAtTitle } from '../ui/Dialog';
import { searchClass, SearchMark } from '../ui/Fields';
import {
  AccessIcon,
  ChangesIcon,
  GroupsIcon,
  LockIcon,
  NextIcon,
  PauseIcon,
  PersonIcon,
  PlusIcon,
  SearchIcon,
  UsageIcon,
} from '../ui/icons';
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
    href: '/access?do=open',
    label: 'Open a tool for a group',
    icon: AccessIcon,
    words: 'give access allow permission team person everyone',
  },
  { href: '/access?do=invite', label: 'Invite people', icon: PersonIcon, words: 'add new colleague employee join' },
  {
    href: '/settings?do=pause',
    label: 'Pause all AI apps',
    icon: PauseIcon,
    words: 'stop agents switch off emergency kill block',
  },
];

const makeGroup: Place = {
  href: '/groups?do=new',
  label: 'Make a group',
  icon: GroupsIcon,
  words: 'new create team',
};

const addToGroup: Place = {
  href: '/groups',
  label: 'Add people to a group',
  icon: GroupsIcon,
  words: 'person member colleague join team',
};

const adminPages: Place[] = [
  { href: '/usage', label: 'Usage', icon: UsageIcon, words: 'numbers statistics how often' },
  { href: '/changes', label: 'Changes', icon: ChangesIcon, words: 'log audit history who changed' },
  { href: '/wishes', label: 'Wishes', icon: PlusIcon, words: 'missing tools suggestions' },
  {
    href: '/report',
    label: 'The last three months',
    icon: UsageIcon,
    words: 'report numbers print management board',
  },
];

const storePage: Place = {
  href: '/what-we-store',
  label: 'What we store, and who sees it',
  icon: LockIcon,
  words: 'privacy data protection gdpr boss manager watch spy record works council delete',
};

const pageWords: Record<string, string> = {
  '/checks': 'confirm approve allow waiting changes',
  '/requests': 'ask approve decide access waiting',
  '/activity': 'history log record boss manager who sees me privacy',
  '/connect': 'chatgpt claude cursor copilot gemini agent assistant key set up',
  '/usage': 'numbers statistics how often',
  '/watch': 'demo story example',
  '/overview': 'dashboard needs attention',
  '/access': 'people permissions rights who can use',
  '/settings': 'company domain email directory guardian retention',
};

function wishFor(text: string, isAdmin: boolean): Place {
  const wish = text.trim();
  return {
    href: `/tools/new${wish ? `?${new URLSearchParams({ wish })}` : ''}`,
    label: isAdmin ? 'Add a tool' : 'Ask for a tool we don’t have',
    icon: PlusIcon,
    words: 'suggest add missing new app wish need table excel sheet csv paste',
  };
}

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

function bestFirst(sections: Section[], text: string, commands: string[]): Section[] {
  const typed = wordsOf(text).join(' ');
  const nameOf = (option: PickerOption) => wordsOf(option.name).join(' ');
  const isNamed = (option: PickerOption) => typed !== '' && nameOf(option).startsWith(typed);
  const isBest = (option: PickerOption) => isNamed(option) || commands.includes(option.key);
  const rankOf = (option: PickerOption) => Number(nameOf(option) === typed) + Number(isNamed(option));
  const best = sections.flatMap(({ options }) => options.filter(isBest)).sort((a, b) => rankOf(b) - rankOf(a));
  const others = sections.map(({ title, options }) => ({ title, options: options.filter((each) => !isBest(each)) }));
  return [{ title: 'Best match', options: best }, ...others].filter(({ options }) => options.length > 0);
}

function useSections(pages: Page[], text: string, onGo: () => void) {
  const { me } = useViewer();
  const latest = useQuery(api.find.everything, { text });
  const found = useLatest(latest);

  const option = (key: string, href: string, name: string, mark: ReactNode, meta?: string): PickerOption => ({
    key,
    name,
    mark,
    meta,
    href,
    onPick: onGo,
  });
  const terms = termsOf(text);
  const keyOf = ({ href, label }: Place) => `${href} ${label}`;
  const placeOptions = (places: Place[]) =>
    places
      .filter(
        ({ label, words = '' }) => terms.length === 0 || scoreOf(terms, [{ text: `${label} ${words}`, weight: 1 }]),
      )
      .map((place) => option(keyOf(place), place.href, place.label, <IconTile icon={place.icon} />, place.meta));
  const commands = [...(me.isAdmin ? forAdmins : []), makeGroup, addToGroup, wishFor('', me.isAdmin)];
  const meant = terms.length > 1 ? commands.filter(({ label, words }) => hasAll(terms, `${label} ${words}`)) : [];

  const { tools = [], actions = [], groups = [], people = [], requests = [] } = (terms.length > 0 && found) || {};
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
        ...placeOptions(commands),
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
    {
      title: 'Pages',
      options: placeOptions([
        ...pages.map((page) => ({ ...page, words: pageWords[page.href] })),
        ...(me.isAdmin ? adminPages : []),
        storePage,
      ]),
    },
  ];
  const isLoading = latest === undefined;
  const shown = bestFirst(sections, text, meant.map(keyOf));
  const isNothing = terms.length > 0 && !isLoading && shown.length === 0;
  const helpDesk = useQuery(api.find.helpDesk, isNothing ? {} : 'skip');
  if (isNothing) {
    const { href, label, icon } = wishFor(text, me.isAdmin);
    const wish = option('wish', href, label, <IconTile icon={icon} />, `“${text.trim()}”`);
    const report = helpDesk && [
      option(
        'report',
        `/tools/${helpDesk.tool.slug}`,
        `Something not working? ${helpDesk.title}`,
        <ToolMark slug={helpDesk.tool.slug} name={helpDesk.tool.name} size="small" />,
        `In ${helpDesk.tool.name}`,
      ),
    ];
    return { isLoading, sections: [{ title: 'Nothing found here', options: [wish, ...(report ?? [])] }] };
  }
  return { isLoading, sections: shown };
}

function Finder({ pages, onClose }: { pages: Page[]; onClose: () => void }) {
  const [text, setText] = useState('');
  const [moved, setMoved] = useState<{ list: string; value: string | null } | null>(null);
  const { sections, isLoading } = useSections(pages, text, () => {
    endAtTitle();
    onClose();
  });
  const list = `${isLoading} ${text}`;
  const first = text === '' ? null : (sections[0]?.options[0]?.key ?? null);
  return (
    <Dialog title="Search" opensKeyboard onClose={onClose}>
      <Command
        query={text}
        onQueryChange={(next) => setText(next)}
        filter={false}
        autoHighlight={false}
        value={moved?.list === list ? moved.value : first}
        onValueChange={(value, { reason }) => {
          if (reason === 'list-navigation' || reason === 'item-hover') setMoved({ list, value });
        }}
        status={isLoading ? 'loading' : 'idle'}
        announcement={countFound}
        className="grid gap-2"
      >
        <div className="relative">
          <SearchMark />
          <CommandInput aria-label={LABEL} placeholder={LABEL} className={searchClass} />
        </div>
        <div className="-mx-2 h-[min(24rem,52dvh)] overflow-y-auto">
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
