'use client';

import { useQuery } from 'convex/react';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useViewer } from '@/components/shell/viewer';
import { AddTable } from '@/components/table/AddTable';
import { AddCloudApp } from '@/components/tools/AddCloudApp';
import { AddOfficeTool } from '@/components/tools/AddOfficeTool';
import { ButtonLink } from '@/components/ui/Button';
import { Choices } from '@/components/ui/Choices';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { MyWishes } from '@/components/wishes/Wishes';
import { api } from '@/convex/_generated/api';

type Kind = 'table' | 'cloud' | 'office' | 'wish';

const table = {
  value: 'table' as const,
  label: 'A table',
  detail: 'A price list, who is on call, a room list. Paste it from Excel or Google Sheets.',
};
const cloud = {
  value: 'cloud' as const,
  label: 'In the cloud',
  detail: 'Apps like Linear, Notion, HubSpot or Google Drive.',
};
const office = {
  value: 'office' as const,
  label: 'Only in the office',
  detail: 'Tools you can’t reach from the internet.',
};
const wish = {
  value: 'wish' as const,
  label: 'Something else, or I don’t know',
  detail: 'Say what you need. The admins see it and answer here.',
};

export default function NewToolPage() {
  const { me } = useViewer();
  const hasCloudApps = useQuery(api.settings.whatWeStore)?.usesComposio;
  const params = useSearchParams();
  const [picked, setPicked] = useState<Kind | null>(params.has('table') ? 'table' : null);
  if (hasCloudApps === undefined) return <PageLoading />;
  const usual = hasCloudApps && !params.has('wish') ? 'cloud' : 'wish';
  const kind = picked ?? (me.isAdmin ? 'table' : usual);
  return (
    <Page
      back={{ href: '/', label: 'Tools' }}
      title="Add a tool"
      intro="Adding a tool opens it for nobody else. The person who runs it decides who gets it."
    >
      <Choices<Kind>
        legend="What is it?"
        value={kind}
        onChange={setPicked}
        options={me.isAdmin ? [table, cloud, office] : [table, ...(hasCloudApps ? [cloud] : []), wish]}
      />
      {kind === 'table' && <AddTable />}
      {kind === 'wish' && <MyWishes />}
      {kind === 'office' && <AddOfficeTool />}
      {kind === 'cloud' && (hasCloudApps ? <AddCloudApp /> : <CloudNotSetUp />)}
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
