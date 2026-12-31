'use client';

import { useAction } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Doc, Id } from '@/convex/_generated/dataModel';
import { useRun } from '@/lib/useRun';
import { Button, buttonClass } from '../ui/Button';
import { OutIcon } from '../ui/icons';
import { Problem } from '../ui/Message';

type OpenableTool = { id: Id<'tools'>; name: string; browser: Doc<'tools'>['browser']; webUrl?: string | null };

type OpenInBrowserProps = { tool: OpenableTool; label?: string; look?: 'primary' | 'secondary' };

export function OpenInBrowser({ tool, label = 'Open', look }: OpenInBrowserProps) {
  const createTicket = useAction(api.tickets.open);
  const { run, pending, problem } = useRun();

  if (tool.browser === 'own' && tool.webUrl) {
    return (
      <a href={tool.webUrl} target="_blank" rel="noreferrer" className={buttonClass(look)}>
        {label}
        <OutIcon className="size-4" />
      </a>
    );
  }
  if (tool.browser !== 'linked') return null;

  const open = () => {
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    void run(async () => {
      const { url } = await createTicket({ toolId: tool.id }).catch((error) => {
        tab?.close();
        throw error;
      });
      if (tab) tab.location.replace(url);
      else window.location.assign(url);
    });
  };

  return (
    <div className="grid gap-1">
      <Button look={look} pending={pending} onClick={open} aria-label={`Open ${tool.name} in the browser`}>
        {label}
        <OutIcon className="size-4" />
      </Button>
      <Problem>{problem}</Problem>
    </div>
  );
}
