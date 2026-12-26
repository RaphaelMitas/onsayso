import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useViewer } from '../shell/viewer';

export function useAddLabel() {
  const { me } = useViewer();
  const facts = useQuery(api.settings.whatWeStore);
  if (!facts) return null;
  return me.isAdmin || facts.usesComposio ? 'Add a tool' : 'I need another tool';
}
