'use client';

import { Button } from '@ui-sdk/react/button';
import { useQuery } from 'convex/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentType, ReactNode } from 'react';
import { useState } from 'react';
import { leave } from '@/app/actions';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { stopHere } from '@/lib/thisDevice';
import { useIsWide } from '@/lib/useIsWide';
import { PausedApps } from '../checks/PausedApps';
import { useWaitingCount, WaitingProvider } from '../checks/Waiting';
import { Banners } from '../settings/Banners';
import { PauseLink } from '../settings/StopSwitch';
import { IconButton } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import {
  AccessIcon,
  ActivityIcon,
  CalendarIcon,
  ConnectIcon,
  DoneIcon,
  GroupsIcon,
  LeaveIcon,
  MoreIcon,
  RequestsIcon,
  SettingsIcon,
  ToolsIcon,
  UsageIcon,
  WatchIcon,
} from '../ui/icons';
import { PersonMark } from '../ui/marks';
import { Notices } from '../ui/Notice';
import { DemoBar } from './DemoBar';
import { FindButton, FindTab } from './Find';
import { News } from './News';
import { useViewer } from './viewer';

type Item = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  count?: number;
  counted?: string;
};

const usage: Item = { href: '/usage', label: 'Usage', icon: UsageIcon };
const manage: Item[] = [
  { href: '/overview', label: 'This week', icon: CalendarIcon },
  { href: '/access', label: 'Access', icon: AccessIcon },
  { href: '/settings', label: 'Settings', icon: SettingsIcon },
];

function useItems() {
  const { me, company } = useViewer();
  const counts = useQuery(api.requests.counts);
  const canSeeUsage = useQuery(api.usage.canSee, me.isAdmin ? 'skip' : {});
  const waiting = useWaitingCount();
  const requests = counts?.yours ?? 0;
  const main: Item[] = [
    { href: '/', label: 'Tools', icon: ToolsIcon },
    {
      href: '/checks',
      label: 'For your OK',
      icon: DoneIcon,
      count: waiting,
      counted: plural(waiting, 'waits for your OK', 'wait for your OK'),
    },
    {
      href: '/requests',
      label: 'Requests',
      icon: RequestsIcon,
      count: requests,
      counted: plural(requests, 'request', 'requests'),
    },
    { href: '/groups', label: 'Groups', icon: GroupsIcon },
    { href: '/activity', label: 'My activity', icon: ActivityIcon },
    { href: '/connect', label: 'Connect your AI app', icon: ConnectIcon },
    ...(company.isDemo ? [{ href: '/watch', label: 'Watch it happen', icon: WatchIcon }] : []),
    ...(canSeeUsage ? [usage] : []),
  ];
  return { main, manage: me.isAdmin ? manage : [] };
}

const alsoUnder: Record<string, string[]> = {
  '/': ['/tools/'],
  '/checks': ['/checks/'],
  '/requests': ['/requests/'],
  '/groups': ['/groups/'],
  '/access': ['/access/', '/activity/'],
  '/overview': ['/overview/', '/wishes', '/usage', '/changes', '/report'],
};

function useIsActive() {
  const path = usePathname();
  return ({ href }: Item) => path === href || (alsoUnder[href] ?? []).some((prefix) => path.startsWith(prefix));
}

function Count({ count, counted }: Pick<Item, 'count' | 'counted'>) {
  if (!count) return null;
  return (
    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1.5 text-xs font-semibold text-onink">
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{counted}</span>
    </span>
  );
}

function SideLinks({ items, onNavigate }: { items: Item[]; onNavigate?: () => void }) {
  const isActive = useIsActive();
  return (
    <ul className="grid gap-px">
      {items.map((item) => (
        <li key={item.href}>
          <Link
            href={item.href}
            onClick={onNavigate}
            aria-current={isActive(item) ? 'page' : undefined}
            className="flex min-h-8.5 items-center gap-2.5 rounded-lg px-2.5 font-medium text-soft transition-colors hover:bg-fill hover:text-ink aria-[current=page]:bg-line/80 aria-[current=page]:text-ink max-md:min-h-11"
          >
            <item.icon />
            <span className="flex-1">{item.label}</span>
            <Count {...item} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ManageLinks({ items, onNavigate }: { items: Item[]; onNavigate?: () => void }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h2 className="mb-1 px-2.5 text-xs font-semibold text-soft">Manage</h2>
      <SideLinks items={items} onNavigate={onNavigate} />
      <PauseLink onPaused={onNavigate} />
    </div>
  );
}

function Account() {
  const { me } = useViewer();
  return (
    <div className="flex items-center gap-2.5">
      <PersonMark name={me.name} />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate font-medium">{me.name}</div>
        <div className="truncate text-xs text-soft">{me.team ?? me.email}</div>
      </div>
      <form action={leave} onSubmit={() => void stopHere()}>
        <IconButton label="Sign out" type="submit">
          <LeaveIcon />
        </IconButton>
      </form>
    </div>
  );
}

function Sidebar({ isWide }: { isWide: boolean }) {
  const { company } = useViewer();
  const items = useItems();
  return (
    <nav
      aria-label="Main"
      className="sticky top-0 flex h-dvh w-60 flex-none flex-col gap-4 overflow-y-auto border-r border-line bg-side px-3 py-4 max-md:hidden print:hidden"
    >
      <div className="truncate px-2.5 pt-1 text-[15px] font-semibold tracking-tight">{company.name}</div>
      <FindButton pages={[...items.main, ...items.manage]} />
      <SideLinks items={items.main} />
      <ManageLinks items={items.manage} />
      <div className="sticky -bottom-4 mt-auto -mb-4 grid gap-3 bg-side pb-4">
        {isWide && <News />}
        <div className="border-t border-line pt-3">
          <Account />
        </div>
      </div>
    </nav>
  );
}

const TABS = 3;
const tab =
  'relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-soft aria-[current=page]:text-ink';

function BottomBar() {
  const { main, manage: extra } = useItems();
  const isActive = useIsActive();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const rest = main.slice(TABS);
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-side pb-[env(safe-area-inset-bottom)] in-[body:has([data-decision-bar])]:hidden md:hidden print:hidden"
    >
      <ul className="grid grid-cols-5">
        {main.slice(0, TABS).map((item) => (
          <li key={item.href}>
            <Link href={item.href} aria-current={isActive(item) ? 'page' : undefined} className={tab}>
              <item.icon className="size-5.5" />
              {item.label}
              <span className="absolute top-1 left-1/2 ml-1.5">
                <Count {...item} />
              </span>
            </Link>
          </li>
        ))}
        <li>
          <FindTab pages={[...main, ...extra]} className={tab} />
        </li>
        <li>
          <Button
            className={tab}
            aria-haspopup="dialog"
            aria-current={[...rest, ...extra].some(isActive) ? 'page' : undefined}
            onClick={() => setOpen(true)}
          >
            <MoreIcon className="size-5.5" />
            More
          </Button>
        </li>
      </ul>
      {open && (
        <Dialog title="More" onClose={close}>
          <SideLinks items={rest} onNavigate={close} />
          <ManageLinks items={extra} onNavigate={close} />
          <div className="border-t border-line pt-3">
            <Account />
          </div>
        </Dialog>
      )}
    </nav>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { company } = useViewer();
  const isWide = useIsWide();
  return (
    <WaitingProvider>
      <a
        href="#content"
        className="sr-only z-40 rounded-lg bg-ink px-3 py-2 text-onink focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <div className="flex">
        <Sidebar isWide={isWide} />
        <div className="min-w-0 flex-1 max-md:pb-[calc(3.5rem+env(safe-area-inset-bottom))]">
          {company.isDemo && <DemoBar />}
          {!isWide && <News />}
          <Banners />
          <PausedApps />
          <main id="content">{children}</main>
        </div>
      </div>
      <BottomBar />
      <Notices />
    </WaitingProvider>
  );
}
