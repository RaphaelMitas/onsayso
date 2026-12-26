import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useViewer } from '../shell/viewer';

export function useAdding() {
  const { me } = useViewer();
  const hasCloudApps = useQuery(api.settings.whatWeStore)?.usesComposio;
  return hasCloudApps === undefined ? null : { hasCloudApps, canAdd: me.isAdmin || hasCloudApps };
}
