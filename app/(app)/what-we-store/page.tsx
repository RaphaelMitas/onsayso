'use client';

import { useQuery } from 'convex/react';
import type { ReactNode } from 'react';
import { RetentionNote } from '@/components/settings/Retention';
import { Button } from '@/components/ui/Button';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { visibilityWords } from '@/lib/visibility';
import { joinWords } from '@/lib/words';

export default function WhatWeStorePage() {
  const facts = useQuery(api.settings.whatWeStore);
  if (!facts) return <PageLoading title="What we store" />;
  const services: { name: string; receives: string }[] = [
    {
      name: 'Convex',
      receives: 'A cloud service that runs our database and server, so it holds everything listed on this page.',
    },
    {
      name: 'WorkOS',
      receives:
        'A sign-in service. Gets your name, your work email, when you sign in, and which AI apps you connected through the browser. It also passes on people and groups from the company directory.',
    },
    ...(facts.usesComposio
      ? [
          {
            name: 'Composio',
            receives:
              'Reaches cloud apps for you. Gets what AI apps send to them and what comes back, and keeps it for up to a year unless that is switched off there. It also holds the connection to your account in each app.',
          },
        ]
      : []),
    ...(facts.sendsEmail
      ? [
          {
            name: 'Resend',
            receives:
              'Sends our emails, for example about requests and pauses. Gets your email address and the text of the email.',
          },
        ]
      : []),
  ];
  const admins = joinWords(facts.admins);
  const { guardian } = facts;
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
      <RetentionNote />
      <Section title="What is recorded">
        <Points>
          <li>
            Each use of a tool, through which AI app or in the browser, and each try by an AI app that was not allowed:
            who, which action, when, how it ended, and when you said yes. What you do on a tool’s own website is not
            recorded here, only that you opened it from this app, and not even that for cloud apps.
          </li>
          <li>
            What was sent, for example a ride number, and the reason the AI app gave for a change. Things that look like
            passwords, keys or card numbers are hidden. The owner of a tool can switch off what was sent. For cloud apps
            it starts off.
          </li>
          <li>
            Requests: the reason, what the AI app tried to do, questions and answers, who decided, and what they wrote.
            Also an okay for one single action, and whether it was used.
          </li>
          <li>Wishes for new tools: what you wrote, who else wants it, and the answer.</li>
          <li>Changes to access, groups, tools, stand-ins and settings, and who made them.</li>
          <li>
            Your name, work email, team, groups, the ID of your WorkOS account, whether you are an admin or paused, and
            who stands in for you and until when.
          </li>
          <li>
            Your connected AI apps: their names, the names of your personal keys, when each was last used, and what you
            let them do in each tool.
          </li>
          <li>
            Numbers without names: how often each tool is used per month and through which AI apps, and how many
            requests and changes there were. Until the month ends, we also keep who used which tool, and who used an AI
            app, tried to change something with it, or had a request opened. That is only for counting people.
          </li>
          <li>
            When someone opens your record or looks into what happened in a tool: who, when, why, what they looked for,
            and who agreed to it.
          </li>
        </Points>
      </Section>
      <Section title="What is not recorded">
        <Points>
          <li>What a tool answered, except a short error message.</li>
          <li>Your conversations with an AI app.</li>
          <li>Passwords. Your personal keys are stored so that nobody can read them, not even an admin.</li>
        </Points>
      </Section>
      <Section title="Who can see it">
        <Points>
          <li>You see your own record.</li>
          <li>
            Admins can open it, but have to give a reason. You see who it was, when, and the reason.{' '}
            {facts.admins.length === 1 ? 'The only admin is' : 'The admins are'} {admins}.
          </li>
          <li>Being someone’s manager opens nothing. A manager who is not an admin can’t see what you do here.</li>
          <li>
            When something went wrong in a tool, its owner or an admin can look for it by words, for at most 7 days,
            with a reason. They see who did what fits, for 30 minutes. If you are among them, you find it in My
            activity.
          </li>
          <li>
            {guardian
              ? `${guardian} has to agree each time before anyone opens a record or looks into a tool. Nobody can look alone, and only with a yes from ${guardian} can this rule end.`
              : 'The company can name a second person, for example from the works council, who has to agree each time. Right now nobody is named, so one admin or owner can look alone.'}
          </li>
          <li>
            The owner of a tool, their stand-in and admins see who can use it, and the requests for it. The owner does
            not see what you did with it in any other way.
          </li>
          <li>
            Admins see all changes to access and settings, which AI apps you connected and when each was last used, and
            wishes for new tools.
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
          <li>
            Your activity is deleted after {plural(facts.retentionDays, 'day', 'days')}, and so are AI apps you signed
            in with but did not use for that long. A shorter time is announced 7 days before it starts.
          </li>
          <li>
            While an action runs or waits for your yes, its details may be held in full. If it needed your yes, the
            details and the answer are deleted 15 minutes after it is over.
          </li>
          <li>
            Requests, wishes, changes, who looked at your record, the names of your keys and the numbers without names
            stay. They also stay if you leave, together with your name.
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
          The AI app you use is not part of this app. What it keeps depends on that app and its settings.
        </p>
      </Section>
    </Page>
  );
}

function Points({ children }: { children: ReactNode }) {
  return <ul className="grid max-w-prose list-disc gap-1.5 pl-4.5 marker:text-soft">{children}</ul>;
}
