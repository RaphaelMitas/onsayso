'use client';

import { useState } from 'react';
import { AddCloudApp } from '@/components/tools/AddCloudApp';
import { AddOfficeTool } from '@/components/tools/AddOfficeTool';
import { Choices } from '@/components/ui/Choices';
import { Page } from '@/components/ui/Page';

type Kind = 'cloud' | 'office';

export default function NewToolPage() {
  const [kind, setKind] = useState<Kind>('cloud');
  return (
    <Page
      back={{ href: '/', label: 'Tools' }}
      title="Add a tool"
      intro="Adding a tool opens it for nobody. The person who runs it decides who gets it."
    >
      <Choices<Kind>
        legend="Where does it run?"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'cloud', label: 'In the cloud', detail: 'Apps like Linear, Notion, HubSpot or Google Drive.' },
          { value: 'office', label: 'Only in the office', detail: 'Tools you can’t reach from the internet.' },
        ]}
      />
      {kind === 'cloud' ? <AddCloudApp /> : <AddOfficeTool />}
    </Page>
  );
}
