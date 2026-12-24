'use client';

import { useAction } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { useNow } from '@/lib/useNow';
import { useRun } from '@/lib/useRun';
import { momentWords } from '@/lib/words';
import { Button } from '../ui/Button';
import { Problem } from '../ui/Message';
import { useNotify } from '../ui/Notice';
import { Row, Rows } from '../ui/Rows';
import type { Tone } from '../ui/Status';
import { Status } from '../ui/Status';
import type { Settings } from './CompanyForm';

export function Services({ settings }: { settings: Settings }) {
  const { connected } = settings;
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
      <Directory settings={settings} />
    </Rows>
  );
}

type ServiceProps = {
  title: string;
  on: boolean;
  works: string;
  missing: string;
  needs: string[];
};

function Service({ title, on, works, missing, needs }: ServiceProps) {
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
    />
  );
}

function Directory({ settings }: { settings: Settings }) {
  const now = useNow();
  const { directorySyncedAt, directoryError } = settings;
  const updated = directorySyncedAt
    ? `People and groups were last updated ${momentWords(directorySyncedAt, now)}.`
    : 'Nothing has come from it yet.';
  const states = {
    none: {
      tone: 'off',
      word: 'Not connected',
      text: 'No company directory is connected. Pause people who leave by hand, or their agent keys keep working.',
    },
    sample: {
      tone: 'off',
      word: 'Sample directory',
      text: 'The people and groups of this demo are invented. In a real company they come from its own directory.',
    },
    connected: { tone: 'ok', word: 'Connected', text: updated },
    problem: { tone: 'no', word: 'Problem', text: updated },
  } satisfies Record<Settings['connected']['directory'], { tone: Tone; word: string; text: string }>;
  const state = settings.connected.directory;
  const { tone, word, text } = states[state];
  return (
    <Row
      title="Company directory"
      meta={
        <>
          <Status tone={tone}>{word}</Status>
          <span aria-hidden="true"> · </span>
          {text}
          {state === 'problem' && <p className="font-medium text-no">{directoryError}</p>}
          {state === 'none' && (
            <p>To connect one, set up Directory Sync in WorkOS. It is picked up within 10 minutes.</p>
          )}
        </>
      }
      aside={state !== 'sample' && <SyncNow />}
    />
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
