'use client';

import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { orWords } from '@/lib/words';
import { ButtonLink } from '../ui/Button';
import { Offer } from '../ui/Message';
import { clientsThatWork, placeOf } from './clients';

export function ConnectOffer() {
  const connection = useQuery(api.connection.get);
  if (!connection) return null;
  const names = clientsThatWork(placeOf(connection)).map(({ label }) => label);
  return (
    <Offer action={<ButtonLink href="/connect">Connect your AI app</ButtonLink>}>
      {orWords(names)} can use these tools for you, with exactly your access. You set it up once.
    </Offer>
  );
}
