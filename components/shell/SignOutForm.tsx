'use client';

import { useMutation } from 'convex/react';
import type { ReactNode } from 'react';
import { leave } from '@/app/actions';
import { api } from '@/convex/_generated/api';
import { stopHere } from '@/lib/thisDevice';

export function SignOutForm({ children }: { children: ReactNode }) {
  const remove = useMutation(api.devices.remove);
  const signOut = async () => {
    const endpoint = await stopHere().catch(() => null);
    if (endpoint) await remove({ endpoint }).catch(() => null);
    await leave();
  };
  return <form action={signOut}>{children}</form>;
}
