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
          <li>
            Each use of a tool, through which agent or in the browser, and each try by an agent that was not allowed:
            who, which action, when, and how it ended. What you do on a tool’s own website is not recorded here, only
            that you opened it from this app, and not even that for cloud apps.
          </li>
          <li>
            What was sent, for example a ride number. Things that look like passwords, keys or card numbers are hidden.
            The owner of a tool can switch this on or off. For cloud apps it starts off.
          </li>
          <li>Requests: the reason, who decided, and what they answered.</li>
          <li>Changes to access, groups, tools and settings, and who made them.</li>
          <li>Your name, work email, team, groups and the ID of your WorkOS account.</li>
          <li>
            The names of your personal keys, when they were last used, and what you let your agents do in each tool.
          </li>
          <li>
            How often each tool is used per month and through which agents, as numbers without names. Until the month
            ends, we also keep who used which tool, and who used an AI app, tried to change something with it, or had a
            request opened. That is only for counting people.
          </li>
          <li>When an admin opens someone’s record: who, when and why.</li>
        </Points>
      </Section>
      <Section title="What is not recorded">
        <Points>
          <li>What a tool answered, except a short error message.</li>
          <li>Your conversations with an agent.</li>
          <li>Passwords. Your personal keys are stored so that nobody can read them, not even an admin.</li>
        </Points>
      </Section>
      <Section title="Who can see it">
        <Points>
          <li>You see your own record.</li>
          <li>An admin can open it, but has to give a reason. You see who it was, when, and the reason.</li>
          <li>
            The owner of a tool and admins see who can use it, and the requests for it. The owner does not see what you
            did with it.
          </li>
          <li>Everyone who can sign in here can look up your name, team, work email and groups.</li>
          <li>
            {visibilityWords[facts.usageVisibility]} can see the usage numbers. Tools that fewer than 5 people used show
            no numbers.
          </li>
          <li>Whoever runs the server can read the database directly. This app does not record that.</li>
        </Points>
      </Section>
      <Section title="How long">
        <Points>
          <li>Your activity is deleted after {plural(facts.retentionDays, 'day', 'days')}.</li>
          <li>
            While an action runs or waits for your yes, its details may be held in full. If it needed your yes, the
            details and the answer are deleted 15 minutes after it is over.
          </li>
          <li>
            Requests, changes to access, who opened your record and the numbers without names stay. They also stay if
            you leave, together with your name.
          </li>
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
