import { env } from '../_generated/server';
import { refuse } from './refuse';

export function appLink(path: string) {
  if (!env.APP_URL) refuse('APP_URL is missing on the Convex deployment.');
  return new URL(path, env.APP_URL).toString();
}

export const mcpAddress = () => `${env.CONVEX_SITE_URL}/mcp`;
