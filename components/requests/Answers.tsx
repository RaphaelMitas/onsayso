'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { usePathname } from 'next/navigation';
import { api } from '@/convex/_generated/api';
import { firstName } from '@/lib/words';
import { ButtonLink, IconButton } from '../ui/Button';
import { CloseIcon } from '../ui/icons';
import { deciderWords } from './outcomeWords';

type Answer = FunctionReturnType<typeof api.requests.news>[number];

function wordsOf(answer: Answer) {
  const { tool, status, once, agent } = answer;
  const by = deciderWords(answer);
  const page = `/requests/${answer.id}`;
  if (status === 'waiting') {
    return {
      title: `${firstName(answer.askedBy ?? 'Someone')} has a question about ${tool.name}`,
      text: answer.question,
      action: 'Answer',
      href: page,
    };
  }
  if (status === 'declined') {
    return { title: `${by} did not open ${tool.name}`, text: answer.note, action: 'See request', href: page };
  }
  if (once)
    return { title: `${by} said yes, once, in ${tool.name}`, text: answer.note, action: 'See what', href: page };
  return {
    title: `${by} opened ${tool.name}`,
    text: answer.note,
    action: 'Open',
    href: agent ? page : `/tools/${tool.slug}`,
  };
}

export function Answers() {
  const path = usePathname();
  const seen = useMutation(api.requests.seen);
  const [answer] = (useQuery(api.requests.news) ?? []).filter(({ id }) => path !== `/requests/${id}`);
  const words = answer && wordsOf(answer);
  const close = () => void (answer && seen({ requestId: answer.id }));
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-20 z-30 mx-auto max-w-md empty:hidden in-[body:has([data-decision-bar])]:top-4 in-[body:has([data-decision-bar])]:bottom-auto md:right-6 md:bottom-6 md:left-auto md:mx-0 md:w-96 print:hidden"
    >
      {words && (
        <div className="flex items-start gap-3 rounded-xl border border-edge bg-raised p-3 pl-4 shadow-lg">
          <div className="grid min-w-0 flex-1 gap-2 py-1">
            <div>
              <p className="font-semibold wrap-anywhere">{words.title}</p>
              {words.text && <p className="wrap-anywhere">“{words.text}”</p>}
            </div>
            <ButtonLink look="primary" className="justify-self-start" href={words.href} onClick={close}>
              {words.action}
            </ButtonLink>
          </div>
          <IconButton label="Close" onClick={close}>
            <CloseIcon />
          </IconButton>
        </div>
      )}
    </div>
  );
}
