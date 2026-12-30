import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';

export type Connector = FunctionReturnType<typeof api.connectors.list>[number];

const ONLINE_MS = 90_000;

export const isOnline = ({ lastSeenAt }: Connector, now: number) => lastSeenAt !== null && now - lastSeenAt < ONLINE_MS;

export const isMissed = (connector: Connector, now: number) =>
  connector.lastSeenAt !== null && !isOnline(connector, now) && connector.offers.some(({ added }) => added);
