import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { ONLINE_MS } from '@/convex/lib/jobTimes';

export type Connector = FunctionReturnType<typeof api.connectors.list>[number];

export const isOnline = ({ lastSeenAt }: Connector, now: number) => lastSeenAt !== null && now - lastSeenAt < ONLINE_MS;

export const isMissed = (connector: Connector, now: number) =>
  connector.lastSeenAt !== null && !isOnline(connector, now) && connector.offers.some(({ added }) => added);
