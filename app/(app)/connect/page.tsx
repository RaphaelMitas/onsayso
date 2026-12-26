'use client';

import { useQuery } from 'convex/react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { useState } from 'react';
import type { Chosen, Client, Step } from '@/components/connect/clients';
import {
  clients,
  clientWith,
  FIRST_MESSAGE,
  guides,
  obstacleFor,
  placeOf,
  previewOf,
} from '@/components/connect/clients';
import type { App, MadeKey } from '@/components/connect/Keys';
import { MakeKey } from '@/components/connect/Keys';
import { AgentAccess } from '@/components/settings/AgentAccess';
import { useViewer } from '@/components/shell/viewer';
import { Button, ButtonLink, buttonClass } from '@/components/ui/Button';
import { Tiles } from '@/components/ui/Choices';
import { CopyBlock } from '@/components/ui/Copy';
import { Fold } from '@/components/ui/Fold';
import { Hint } from '@/components/ui/Message';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { Tag } from '@/components/ui/Rows';
import { Status } from '@/components/ui/Status';
import { api } from '@/convex/_generated/api';
import { useNow } from '@/lib/useNow';
import { sinceWords } from '@/lib/words';

const TITLE = 'Connect your AI app';

type Connection = { address: string; hasSignIn: boolean; apps: App[] };

export default function ConnectPage() {
  const { me } = useViewer();
  const connection = useQuery(api.connection.get);
  const picked = clientWith(useSearchParams().get('app'));
  const router = useRouter();
  if (!connection) return <PageLoading title={TITLE} />;
  return (
    <Page
      title={TITLE}
      intro="Your AI app can then use your tools for you, with exactly your access. You do this once."
    >
      <Tiles<Client>
        legend="Which AI app do you use?"
        options={[...clients]}
        value={picked?.value ?? null}
        onChange={(value) => router.replace(`/connect?app=${value}`, { scroll: false })}
      />
      {picked && <Guide key={picked.value} client={picked} connection={connection} />}
      <AgentAccess personId={me.id} />
    </Page>
  );
}

function Guide({ client, connection }: { client: Chosen; connection: Connection }) {
  const place = placeOf(connection);
  const { company } = useViewer();
  const obstacle = obstacleFor(client, place, company.isDemo);
  const [made, setMade] = useState<MadeKey | null>(null);
  const [needsKey, setNeedsKey] = useState(!connection.hasSignIn);
  if (obstacle) return <Preview client={client} intro={obstacle} />;

  const isOther = client.value === 'other';
  const setup = { ...connection, ...place, hasSignIn: !needsKey, key: made?.key ?? null };
  const { steps, byHand, note } = guides[client.value](setup);
  const name = made?.name ?? (isOther ? 'your AI app' : client.label);
  const isReady = !needsKey || made !== null;
  const keyStep: Step = {
    text: made
      ? `Your key is made. It is already part of the next steps. It is shown only until you leave this page.`
      : 'Create a key. With it, this one app can act for you, and you can take it back any time.',
  };
  return (
    <Section title={isOther ? 'Connect it' : `Connect ${client.label}`}>
      <div className="grid gap-5">
        <Steps
          steps={[...(needsKey ? [keyStep] : []), ...(isReady ? [...steps, sayHello(name)] : [])]}
          first={needsKey && !made && <MakeKey name={isOther ? null : client.label} onMade={setMade} />}
        />
        {isReady && byHand && (
          <Fold label="The button does nothing?">
            <Steps steps={byHand} />
          </Fold>
        )}
        {isOther && !needsKey && (
          <Fold label="Your app can’t sign in through the browser?">
            <Button onClick={() => setNeedsKey(true)}>Use a key instead</Button>
          </Fold>
        )}
        {isReady && note && <Hint>{note}</Hint>}
        {isReady && <Connected name={name} apps={connection.apps} keyId={made?.keyId} />}
      </div>
    </Section>
  );
}

const sayHello = (name: string): Step => ({
  text: `Say this to ${name}.`,
  code: { label: 'First message', text: FIRST_MESSAGE },
});

function Steps({ steps, first }: { steps: Step[]; first?: ReactNode }) {
  return (
    <ol className="grid gap-5">
      {steps.map(({ text, code, button }, index) => (
        <li key={index} className="grid grid-cols-[1.75rem_minmax(0,1fr)] items-start">
          <span aria-hidden="true" className="font-semibold text-soft tabular-nums">
            {index + 1}.
          </span>
          <div className="grid gap-2">
            <p className="max-w-prose">{text}</p>
            {index === 0 && first}
            {button && (
              <a href={button.href} className={buttonClass('primary', 'justify-self-start')}>
                {button.label}
              </a>
            )}
            {code && <CopyBlock {...code} isProse={code.label === 'First message'} />}
          </div>
        </li>
      ))}
    </ol>
  );
}

function Connected({ name, apps, keyId }: { name: string; apps: App[]; keyId?: App['keyId'] }) {
  const now = useNow();
  const [before] = useState(apps);
  const isUsedSince = ({ key, lastUsedAt }: App) =>
    lastUsedAt !== (before.find((app) => app.key === key)?.lastUsedAt ?? null);
  const app = apps.find((each) => (keyId ? each.keyId === keyId && each.lastUsedAt : isUsedSince(each)));
  const lastUsedAt = app?.lastUsedAt;
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3.5 transition-colors ${lastUsedAt ? 'border-ok' : 'border-line'}`}
    >
      <p>
        <Status tone={lastUsedAt ? 'ok' : 'wait'}>{app ? `${app.name} is connected` : `Waiting for ${name}`}</Status>
        <span className="text-soft">
          {lastUsedAt
            ? `, last used ${sinceWords(lastUsedAt, now)}.`
            : '. This changes by itself with its first message.'}
        </span>
      </p>
      {lastUsedAt && <ButtonLink href="/">Go to your tools</ButtonLink>}
    </div>
  );
}

function Preview({ client, intro }: { client: Chosen; intro: string }) {
  const { company } = useViewer();
  const { steps, note } = previewOf(client.value);
  return (
    <Section title={`Connect ${client.label}`}>
      <div className="grid gap-4">
        <p className="max-w-prose text-base">{intro}</p>
        <div className="grid gap-4 rounded-xl border border-dashed border-edge p-4 text-soft sm:p-5">
          <p>
            <Tag>Only a preview</Tag>
          </p>
          <ol className="grid gap-3.5">
            {[...steps, sayHello(client.label)].map(({ text, code }, index) => (
              <li key={index} className="grid grid-cols-[1.75rem_minmax(0,1fr)]">
                <span aria-hidden="true" className="font-semibold tabular-nums">
                  {index + 1}.
                </span>
                <div className="grid max-w-prose gap-1">
                  <p>{text}</p>
                  {code && <p className="font-medium wrap-anywhere">{code.text}</p>}
                </div>
              </li>
            ))}
          </ol>
          {note && <p className="max-w-prose">{note}</p>}
        </div>
        {company.isDemo && (
          <ButtonLink href="/watch" look="primary" className="justify-self-start">
            Watch it happen
          </ButtonLink>
        )}
      </div>
    </Section>
  );
}
