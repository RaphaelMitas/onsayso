import type { Infer } from 'convex/values';
import type { usageVisibility } from '@/convex/schema';

export const visibilityWords = {
  admins: 'Only admins',
  owners: 'Admins, and tool owners for their own tools,',
  everyone: 'Everyone in the company',
} satisfies Record<Infer<typeof usageVisibility>, string>;
