'use client';

import { useQuery } from 'convex/react';
import { useState } from 'react';
import { useViewer } from '@/components/shell/viewer';
import { AddCloudApp } from '@/components/tools/AddCloudApp';
import { AddOfficeTool, AskAnAdmin } from '@/components/tools/AddOfficeTool';
import { useAddLabel } from '@/components/tools/useAddLabel';
import { ButtonLink } from '@/components/ui/Button';
import { Choices } from '@/components/ui/Choices';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { api } from '@/convex/_generated/api';

type Kind = 'cloud' | 'office';

export default function NewToolPage() {
  const facts = useQuery(api.settings.whatWeStore);
  const title = useAddLabel();
  const [picked, setPicked] = useState<Kind | null>(null);
  if (!facts || !title) return <PageLoading title="Tool" />;
  const kind = picked ?? (facts.usesComposio ? 'cloud' : 'office');
  return (
    <Page
      back={{ href: '/', label: 'Tools' }}
      title={title}
      intro={
        title === 'Add a tool'
          ? 'Adding a tool opens it for nobody else. The person who runs it decides who gets it.'
          : 'An admin adds new tools. The person who runs a tool then decides who gets it.'
      }
    >
      <Choices<Kind>
        legend="Where does it run?"
        value={kind}
        onChange={setPicked}
        options={[
          { value: 'cloud', label: 'In the cloud', detail: 'Apps like Linear, Notion, HubSpot or Google Drive.' },
          { value: 'office', label: 'Only in the office', detail: 'Tools you can’t reach from the internet.' },
        ]}
      />
      {kind === 'office' ? <AddOfficeTool /> : facts.usesComposio ? <AddCloudApp /> : <CloudNotSetUp />}
    </Page>
  );
}

function CloudNotSetUp() {
  const { me } = useViewer();
  return (
    <Section title="Cloud apps are not set up here yet">
      <div className="grid gap-3 border-y border-line py-4">
        {me.isAdmin ? (
          <>
            <p className="max-w-prose">Whoever runs the server can set them up. The settings say what is needed.</p>
            <ButtonLink href="/settings" className="justify-self-start">
              Go to settings
            </ButtonLink>
          </>
        ) : (
          <AskAnAdmin>Say which app you need and what for.</AskAnAdmin>
        )}
      </div>
    </Section>
  );
}
