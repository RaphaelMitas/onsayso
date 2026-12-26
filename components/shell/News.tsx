'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/convex/_generated/api';
import { firstName } from '@/lib/words';
import { deciderWords } from '../requests/outcomeWords';
import { ButtonLink, IconButton } from '../ui/Button';
import { CloseIcon } from '../ui/icons';

type Check = FunctionReturnType<typeof api.checks.waiting>[number];
type Answer = FunctionReturnType<typeof api.requests.news>[number];
type WishAnswer = FunctionReturnType<typeof api.wishes.news>[number];
type Item = {
  key: string;
  title: string;
  text: string | null;
  action: string;
  href: string;
  ownPages: string[];
  isOnHome?: boolean;
  toolPage?: string;
  onOver?: () => void;
};

const ENOUGH_PAGES = 2;
const CLOSED = 'closed';
const storeKey = (key: string) => `news ${key}`;

function checkItem({ id, agent, confirmLabel }: Check): Item {
  const href = `/checks/${id}`;
  return {
    key: id,
    title: `${agent} needs your OK`,
    text: confirmLabel,
    action: 'Check it',
    href,
    ownPages: ['/checks', href],
    isOnHome: true,
  };
}

function answerItem(answer: Answer, onOver: () => void): Item {
  const { id, at, tool, status, once, agent, question, note } = answer;
  const by = deciderWords(answer);
  const page = `/requests/${id}`;
  const item = { key: [id, at, question].join(), text: note && `“${note}”`, href: page, ownPages: [page], onOver };
  if (status === 'waiting') {
    const title = `${firstName(answer.askedBy ?? 'Someone')} has a question about ${tool.name}`;
    return { ...item, title, text: question && `“${question}”`, action: 'Answer' };
  }
  const toolPage = `/tools/${tool.slug}`;
  if (status === 'declined') {
    return { ...item, toolPage, title: `${by} did not open ${tool.name}`, action: 'See request' };
  }
  if (once) return { ...item, toolPage, title: `${by} said yes, once, in ${tool.name}`, action: 'See what' };
  return { ...item, toolPage, title: `${by} opened ${tool.name}`, action: 'Open', href: agent ? page : toolPage };
}

function wishItem({ id, tool, note, text, answeredBy }: WishAnswer, onOver: () => void): Item {
  const by = firstName(answeredBy ?? 'An admin');
  const page = tool ? `/tools/${tool.slug}` : '/wishes';
  return {
    key: `wish ${id}`,
    title: tool ? `${by} says ${tool.name} does what you asked for` : `${by} said no to your wish for a tool`,
    text: note ? `“${note}”` : `You asked for: “${text}”`,
    action: 'See it',
    href: page,
    ownPages: [],
    toolPage: page,
    onOver,
  };
}

const isQuiet = (path: string) => path === '/watch' || path === '/checks' || path.startsWith('/checks/');

function Card({ item, isHere, onFinish }: { item: Item; isHere: boolean; onFinish: () => void }) {
  return (
    <div
      data-news=""
      className="grid grid-rows-[1fr] border-edge bg-raised transition-[grid-template-rows,opacity] duration-300 max-md:border-b max-md:shadow-md md:rounded-xl md:border md:shadow-sm starting:grid-rows-[0fr] starting:opacity-0"
    >
      <div className="flex min-h-0 items-start overflow-hidden">
        <div className="flex min-w-0 flex-1 items-center gap-3 py-2 pl-4 md:flex-col md:items-start md:gap-2 md:py-2.5 md:pl-3.5">
          <div className="min-w-0 max-md:flex-1">
            <p className="font-semibold wrap-anywhere">{item.title}</p>
            {item.text && <p className="line-clamp-2 wrap-anywhere md:line-clamp-4">{item.text}</p>}
          </div>
          {!isHere && (
            <ButtonLink href={item.href} onClick={onFinish}>
              {item.action}
            </ButtonLink>
          )}
        </div>
        <IconButton label="Close" className="m-1" onClick={onFinish}>
          <CloseIcon />
        </IconButton>
      </div>
    </div>
  );
}

export function News() {
  const path = usePathname();
  const seen = useMutation(api.requests.seen);
  const checks = useQuery(api.checks.waiting) ?? [];
  const answers = useQuery(api.requests.news) ?? [];
  const wishes = useQuery(api.wishes.news) ?? [];
  const seenWish = useMutation(api.wishes.seen);
  const [shown, setShown] = useState<Record<string, string[]>>({});

  const pagesOf = (key: string) =>
    shown[key] ?? window.sessionStorage.getItem(storeKey(key))?.split(' ').filter(Boolean) ?? [];
  const keep = (key: string, pages: string[]) => {
    setShown((known) => ({ ...known, [key]: pages }));
    window.sessionStorage.setItem(storeKey(key), pages.join(' '));
  };
  const finish = ({ key, onOver }: Item) => {
    keep(key, [CLOSED]);
    onOver?.();
  };

  const items = [
    ...checks.map(checkItem),
    ...answers.map((answer) => answerItem(answer, () => void seen({ requestId: answer.id }))),
    ...wishes.map((wish) => wishItem(wish, () => void seenWish({ wishId: wish.id }))),
  ].filter(({ key }) => !pagesOf(key).includes(CLOSED));
  const isOver = ({ key, ownPages, toolPage }: Item) => {
    const pages = pagesOf(key);
    if (ownPages.includes(path)) return true;
    return !pages.includes(path) && (pages.length >= ENOUGH_PAGES || (pages.length > 0 && path === toolPage));
  };
  const item = isQuiet(path) ? undefined : items.find((each) => !isOver(each));
  const noteShown = (node: HTMLElement | null) => {
    if (!node || !item) return;
    const pages = pagesOf(item.key);
    if (!pages.includes(path)) keep(item.key, [...pages, path]);
  };

  return (
    <>
      <div role="status" className="z-20 max-md:sticky max-md:top-0 print:hidden">
        {item && (
          <div key={item.key} ref={noteShown}>
            {item.isOnHome && path === '/' ? (
              <p className="sr-only">
                {item.title}: {item.text}
              </p>
            ) : (
              <Card item={item} isHere={item.href === path} onFinish={() => finish(item)} />
            )}
          </div>
        )}
      </div>
      {items.filter(isOver).map((each) => (
        <span key={each.key} hidden ref={(node) => (node ? finish(each) : undefined)} />
      ))}
    </>
  );
}
