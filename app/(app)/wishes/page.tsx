'use client';

import { useViewer } from '@/components/shell/viewer';
import { Page } from '@/components/ui/Page';
import { MyWishes, WishesToAnswer } from '@/components/wishes/Wishes';

export default function WishesPage() {
  const { me } = useViewer();
  return (
    <Page
      title="Wishes"
      intro={
        me.isAdmin
          ? 'Tools people need and you don’t have yet.'
          : 'Tools you need that are not here yet. The admins answer.'
      }
    >
      {me.isAdmin ? <WishesToAnswer /> : <MyWishes />}
    </Page>
  );
}
