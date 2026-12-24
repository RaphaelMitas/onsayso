'use client';

import { useQuery } from 'convex/react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { visibilityWords } from '@/lib/visibility';

export default function WhatWeStorePage() {
  const facts = useQuery(api.settings.whatWeStore);
  if (!facts) return <PageLoading title="What we store" />;
  const services: { name: string; receives: string }[] = [
    {
      name: 'Convex',
      receives: 'Runs the database and server of this app, so it holds everything listed on this page.',
    },
    { name: 'WorkOS', receives: 'Handles the sign-in. Gets your name, your work email and when you sign in.' },
    ...(facts.usesComposio
      ? [
          {
            name: 'Composio',
            receives:
              'Reaches cloud apps for you. Gets what agents send to those apps and what comes back, and keeps it for up to a year unless that is switched off there. It also holds the connection to your account in each app.',
          },
        ]
      : []),
    ...(facts.sendsEmail
      ? [
          {
            name: 'Resend',
            receives: 'Sends the emails about requests. Gets your email address and the text of the email.',
          },
        ]
      : []),
  ];
  return (
    <Page
      title="What we store"
      intro={`What this app keeps about people at ${facts.companyName}, and who can see it.`}
      actions={
        <Button className="print:hidden" onClick={() => window.print()}>
          Print
        </Button>
      }
    >
      <Section title="What is recorded">
        <Points>
          <li>Each use of a tool: who, through which agent, which action, when, and whether it worked.</li>
          <li>
            What the agent sent, for example a ride number. Things that look like passwords, keys or card numbers are
            hidden. The owner of a tool can switch this off.
          </li>
          <li>Requests: the reason, who decided, and what they answered.</li>
          <li>Changes to access, groups, tools and settings, and who made them.</li>
          <li>Your name, work email, team and groups.</li>
          <li>How often each tool is used per month, as numbers without names.</li>
        </Points>
      </Section>
      <Section title="What is not recorded">
        <Points>
          <li>
            What a tool answered. If your agent has to wait for your yes, the answer is held for it for 15 minutes at
            most.
          </li>
          <li>Your conversations with an agent.</li>
          <li>Passwords. Your personal keys are stored so that nobody can read them, not even an admin.</li>
        </Points>
      </Section>
      <Section title="Who can see it">
        <Points>
          <li>You see your own record.</li>
          <li>An admin can open it, but has to give a reason. You see who it was, when, and the reason.</li>
          <li>The owner of a tool sees who can use it, and the requests for it. Not what you did with it.</li>
          <li>
            {visibilityWords[facts.usageVisibility]} can see the usage numbers. Tools that fewer than 5 people used show
            no numbers.
          </li>
        </Points>
      </Section>
      <Section title="How long">
        <Points>
          <li>Your activity is deleted after {plural(facts.retentionDays, 'day', 'days')}.</li>
          <li>Decisions about access and the numbers without names stay.</li>
        </Points>
      </Section>
      <Section title="Which outside services get something">
        <dl className="divide-y divide-line border-y border-line">
          {services.map((service) => (
            <div key={service.name} className="grid gap-x-6 py-2.5 sm:grid-cols-[8rem_1fr]">
              <dt className="font-medium">{service.name}</dt>
              <dd>{service.receives}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 max-w-prose text-soft">
          The AI agent you use is not part of this app. What it keeps depends on the agent and its settings.
        </p>
      </Section>
    </Page>
  );
}

function Points({ children }: { children: ReactNode }) {
  return <ul className="grid max-w-prose list-disc gap-1.5 pl-4.5 marker:text-soft">{children}</ul>;
}
