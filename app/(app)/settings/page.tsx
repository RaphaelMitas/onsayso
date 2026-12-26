'use client';

import { useMutation, useQuery } from 'convex/react';
import type { FunctionArgs } from 'convex/server';
import { BeforeYouSign } from '@/components/report/BeforeYouSign';
import { CompanyForm } from '@/components/settings/CompanyForm';
import { EveryoneTools } from '@/components/settings/EveryoneTools';
import { Guardian } from '@/components/settings/Guardian';
import { InviteMessage } from '@/components/settings/InviteMessage';
import { Retention } from '@/components/settings/Retention';
import { Services } from '@/components/settings/Services';
import { StopSwitch } from '@/components/settings/StopSwitch';
import { useViewer } from '@/components/shell/viewer';
import { Choices } from '@/components/ui/Choices';
import { Problem } from '@/components/ui/Message';
import { notify } from '@/components/ui/Notice';
import { Missing, Page, PageLoading, Section } from '@/components/ui/Page';
import { api } from '@/convex/_generated/api';
import { useRun } from '@/lib/useRun';

export default function SettingsPage() {
  const { me } = useViewer();
  const settings = useQuery(api.settings.get, me.isAdmin ? {} : 'skip');
  const update = useMutation(api.settings.update);
  const { run, problem } = useRun();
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
      <StopSwitch />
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
      <Guardian guardian={settings.guardian} />
      <div id="directory" className="scroll-mt-4">
        <Section title="Outside services">
          <Services settings={settings} />
        </Section>
      </div>
      <Section title="Tell everyone" note="Send this to your company when you are ready.">
        <InviteMessage settings={settings} />
      </Section>
      <BeforeYouSign>What it costs, who runs it, what happens when something is down, and how to leave:</BeforeYouSign>
    </Page>
  );
}
