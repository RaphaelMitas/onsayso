'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionArgs } from 'convex/server';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { CompanyForm } from '@/components/settings/CompanyForm';
import { EveryoneTools } from '@/components/settings/EveryoneTools';
import { InviteMessage } from '@/components/settings/InviteMessage';
import { Services } from '@/components/settings/Services';
import { useViewer } from '@/components/shell/viewer';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Choices } from '@/components/ui/Choices';
import { TextField } from '@/components/ui/Fields';
import { Problem } from '@/components/ui/Message';
import { useNotify } from '@/components/ui/Notice';
import { Missing, Page, PageLoading, Section } from '@/components/ui/Page';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';

export default function SettingsPage() {
  const { me } = useViewer();
  const settings = useQuery(api.settings.get, me.isAdmin ? {} : 'skip');
  const update = useMutation(api.settings.update);
  const { run, problem } = useRun();
  const notify = useNotify();
  if (!me.isAdmin) {
    return <Missing title="Only admins can open this page">Ask an admin if something here should change.</Missing>;
  }
  if (!settings) return <PageLoading title="Settings" />;

  const saved = () => notify('Saved');
  const save = (change: FunctionArgs<typeof api.settings.update>) =>
    void run(async () => {
      await update(change);
      saved();
    });

  return (
    <Page title="Settings">
      <Section title="Company">
        <CompanyForm settings={settings} submitLabel="Save" onSaved={saved} />
      </Section>
      <Section title="What everyone gets" note="Open these for the whole company, including people who join later.">
        <EveryoneTools />
      </Section>
      <div className="grid gap-3">
        <Choices
          legend="Who can see usage numbers?"
          value={settings.usageVisibility}
          onChange={(usageVisibility) => save({ usageVisibility })}
          options={[
            { value: 'admins', label: 'Only admins' },
            { value: 'owners', label: 'Admins and tool owners', detail: 'Owners see the numbers of their own tools.' },
            { value: 'everyone', label: 'Everyone' },
          ]}
        />
        <p className="text-soft">The numbers never say who used something, whatever you choose.</p>
        <Problem>{problem}</Problem>
      </div>
      <Retention key={settings.retentionDays} days={settings.retentionDays} />
      <Section title="Outside services">
        <Services settings={settings} />
      </Section>
      <Section title="Tell everyone" note="Send this to your company when you are ready.">
        <InviteMessage settings={settings} />
      </Section>
    </Page>
  );
}

function Retention({ days }: { days: number }) {
  const update = useMutation(api.settings.update);
  const { run, pending, problem } = useRun();
  const notify = useNotify();
  const [text, setText] = useState(String(days));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await update({ retentionDays: Number(text) });
      notify('Saved');
    });
  };
  return (
    <Section
      title="How long records are kept"
      note="People’s activity is deleted after this many days."
      aside={<ButtonLink href="/what-we-store">What we store</ButtonLink>}
    >
      <form onSubmit={submit} className="grid gap-3">
        <div className="flex items-end gap-2">
          <div className="w-28">
            <TextField
              label="Days"
              type="number"
              min={1}
              max={365}
              value={text}
              onChange={(event) => setText(event.target.value)}
              required
            />
          </div>
          <Button type="submit" pending={pending} disabled={text === String(days)} className="min-h-9">
            Save
          </Button>
        </div>
        <Problem>{problem}</Problem>
      </form>
    </Section>
  );
}
