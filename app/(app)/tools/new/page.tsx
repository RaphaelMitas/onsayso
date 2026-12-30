'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useViewer } from '@/components/shell/viewer';
import { AddCloudApp } from '@/components/tools/AddCloudApp';
import { AddOfficeTool } from '@/components/tools/AddOfficeTool';
import { useAdding } from '@/components/tools/useAdding';
import { ButtonLink } from '@/components/ui/Button';
import { Choices } from '@/components/ui/Choices';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { MyWishes } from '@/components/wishes/Wishes';

type Kind = 'cloud' | 'office' | 'wish';

const back = { href: '/', label: 'Tools' };

export default function NewToolPage() {
  const { me } = useViewer();
  const adding = useAdding();
  const wanted = useSearchParams();
  const first = me.isAdmin ? wanted.has('office') && 'office' : wanted.has('wish') && 'wish';
  const [picked, setPicked] = useState<Kind | null>(first || null);
  if (!adding) return <PageLoading />;
  if (!adding.canAdd) {
    return (
      <Page
        back={back}
        title="I need a tool we don’t have"
        intro="Say what you need. The admins see it and answer here."
      >
        <MyWishes />
      </Page>
    );
  }
  const kind = picked ?? (adding.hasCloudApps ? 'cloud' : 'office');
  return (
    <Page
      back={back}
      title="Add a tool"
      intro="Adding a tool opens it for nobody else. The person who runs it decides who gets it."
    >
      <Choices<Kind>
        legend="Where does it run?"
        value={kind}
        onChange={setPicked}
        options={[
          { value: 'cloud', label: 'In the cloud', detail: 'Apps like Linear, Notion, HubSpot or Google Drive.' },
          me.isAdmin
            ? { value: 'office', label: 'Only in the office', detail: 'Tools you can’t reach from the internet.' }
            : {
                value: 'wish',
                label: 'Somewhere else, or I don’t know',
                detail: 'Say what you need. The admins see it and answer here.',
              },
        ]}
      />
      {kind === 'wish' && <MyWishes />}
      {kind === 'office' && <AddOfficeTool />}
      {kind === 'cloud' && (adding.hasCloudApps ? <AddCloudApp /> : <CloudNotSetUp />)}
    </Page>
  );
}

function CloudNotSetUp() {
  return (
    <Section title="Cloud apps are not set up here yet">
      <div className="grid gap-3 border-y border-line py-4">
        <p className="max-w-prose">Whoever runs the server can set them up. The settings say what is needed.</p>
        <ButtonLink href="/settings" className="justify-self-start">
          Go to settings
        </ButtonLink>
      </div>
    </Section>
  );
}
