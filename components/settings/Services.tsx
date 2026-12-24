'use client';

import { useAction } from 'convex/react';
import type { ReactNode } from 'react';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { momentWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { Problem } from '../ui/Message';
import { useNotify } from '../ui/Notice';
import { Row, Rows } from '../ui/Rows';
import { Status } from '../ui/Status';
import type { Settings } from './CompanyForm';

export function Services({ settings }: { settings: Settings }) {
  const { connected } = settings;
  const now = useNow();
  return (
    <Rows>
      <Service
        title="Email"
        on={connected.email}
        works="Owners get an email when someone asks, and people hear about the answer."
        missing="Owners only see requests when they open this app."
        needs={['RESEND_API_KEY', 'EMAIL_FROM']}
      />
      <Service
        title="Agents sign in through the browser"
        on={connected.agentSignIn}
        works="People connect Claude, ChatGPT or Cursor with their work account."
        missing="Agents need a personal key, and ChatGPT can’t connect at all."
        needs={['AUTHKIT_DOMAIN']}
      />
      <Service
        title="Cloud apps"
        on={connected.composio}
        works="Tools like Linear or Notion can be added. They are reached through Composio."
        missing="Only office tools can be added."
        needs={['COMPOSIO_API_KEY']}
      />
      <Service
        title="Company directory"
        on={connected.directory}
        works={
          settings.directorySyncedAt
            ? `People and groups were last updated ${momentWords(settings.directorySyncedAt, now)}.`
            : 'Nothing has come from the directory yet.'
        }
        missing="Groups are made by hand, and people who leave have to be paused by hand."
        needs={['WORKOS_API_KEY']}
        aside={connected.directory && <SyncNow />}
      >
        <Problem>{settings.directoryError ?? null}</Problem>
      </Service>
    </Rows>
  );
}

type ServiceProps = {
  title: string;
  on: boolean;
  works: string;
  missing: string;
  needs: string[];
  aside?: ReactNode;
  children?: ReactNode;
};

function Service({ title, on, works, missing, needs, aside, children }: ServiceProps) {
  return (
    <Row
      title={title}
      meta={
        <>
          <Status tone={on ? 'ok' : 'off'}>{on ? 'Set up' : 'Not set up'}</Status>
          <span aria-hidden="true"> · </span>
          {on ? works : missing}
          {!on && (
            <p>
              To set it up, whoever runs the server adds{' '}
              {needs.map((name, index) => (
                <span key={name}>
                  {index > 0 && ' and '}
                  <code className="font-mono text-[12.5px] text-ink">{name}</code>
                </span>
              ))}
              .
            </p>
          )}
        </>
      }
      aside={aside}
    >
      {children}
    </Row>
  );
}

function SyncNow() {
  const sync = useAction(api.directory.syncNow);
  const { run, pending, problem } = useRun();
  const notify = useNotify();
  return (
    <div className="grid justify-items-end gap-1">
      <Button
        pending={pending}
        onClick={() =>
          void run(async () => {
            const { people, groups } = await sync();
            notify(`${plural(people, 'person', 'people')} and ${plural(groups, 'group', 'groups')} updated`);
          })
        }
      >
        Sync now
      </Button>
      <Problem>{problem}</Problem>
    </div>
  );
}
