'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import type { Client } from '@/components/connect/clients';
import { clients, guides } from '@/components/connect/clients';
import { Keys } from '@/components/connect/Keys';
import { Segmented } from '@/components/ui/Choices';
import { CopyBlock } from '@/components/ui/Copy';
import { Hint } from '@/components/ui/Message';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { api } from '@/convex/_generated/api';

const FIRST_PROMPT = 'What can I use here, and what could I ask for?';

const onThisComputer = (address: string) => ['127.0.0.1', 'localhost'].includes(new URL(address).hostname);

export default function ConnectPage() {
  const connection = useQuery(api.connection.get);
  const [picked, setPicked] = useState<Client | null>(null);
  const [key, setKey] = useState<string | null>(null);
  if (!connection) return <PageLoading title="Connect an agent" />;

  const isLocal = onThisComputer(connection.address);
  const client = picked ?? (isLocal ? 'code' : 'claude');
  const { steps, note } = guides[client]({ ...connection, key });
  const keys = <Keys needed={!connection.hasSignIn} onCreated={setKey} />;

  return (
    <Page
      title="Connect an agent"
      intro="Your agent gets exactly the tools you have, never more. You do this once per agent, new tools show up by themselves."
    >
      <Section title="The address" note="The same for everyone in the company. It opens nothing without you.">
        <CopyBlock label="Address for agents" text={connection.address} />
        {isLocal && (
          <p className="mt-2 text-soft">
            This address only works on this computer, so use Claude Code or Cursor here. Claude and ChatGPT on the web
            can’t reach it.
          </p>
        )}
      </Section>

      {!connection.hasSignIn && keys}

      <Section title="Set it up">
        <div className="grid gap-5">
          <div className="max-sm:-mx-1">
            <Segmented label="Your agent" options={[...clients]} value={client} onChange={setPicked} />
          </div>
          {steps.length > 0 && (
            <ol className="grid gap-4">
              {steps.map((step, index) => (
                <li key={index} className="grid grid-cols-[1.75rem_minmax(0,1fr)] items-start">
                  <span aria-hidden="true" className="font-semibold text-soft tabular-nums">
                    {index + 1}.
                  </span>
                  <div className="grid gap-2">
                    <p className="max-w-prose">{step.text}</p>
                    {step.code && <CopyBlock {...step.code} />}
                  </div>
                </li>
              ))}
            </ol>
          )}
          {note && <Hint>{note}</Hint>}
        </div>
      </Section>

      <Section title="Try it" note="Paste this into your agent as the first message.">
        <CopyBlock isProse label="First message" text={FIRST_PROMPT} />
      </Section>

      {connection.hasSignIn && keys}
    </Page>
  );
}
