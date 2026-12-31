'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { askWords } from '@/convex/lib/actionAdvice';
import { useViewer } from '../shell/viewer';
import { CopyButton } from '../ui/Copy';
import { Section } from '../ui/Page';
import type { ToolDetails } from './WhyChain';

const MAX_EXAMPLES = 3;

type TryItProps = { tool: ToolDetails; examples?: string[]; aside?: ReactNode };

export function TryIt({ tool, examples: given = tool.examples, aside }: TryItProps) {
  const { me } = useViewer();
  const fromActions = tool.actions
    .filter((action) => action.enabled && (action.level === 'look' || tool.level === 'change'))
    .map((action) => `${askWords(action.title)} in ${tool.name}.`);
  const examples = (given.length > 0 ? given : fromActions).slice(0, MAX_EXAMPLES);
  if (examples.length === 0) return null;
  return (
    <Section
      title="Try it with your AI app"
      aside={aside}
      note={
        me.hasAgent ? (
          'Copy one of these into a chat.'
        ) : (
          <>
            Copy one of these into a chat.{' '}
            <Link href="/connect" className="font-medium text-ink underline decoration-edge underline-offset-3">
              Connect your AI app
            </Link>{' '}
            first.
          </>
        )
      }
    >
      <ul className="divide-y divide-line border-y border-line">
        {examples.map((example) => (
          <li key={example} className="flex items-center justify-between gap-4 py-2.5">
            <span className="min-w-0 wrap-anywhere">“{example}”</span>
            <CopyButton text={example} />
          </li>
        ))}
      </ul>
    </Section>
  );
}
