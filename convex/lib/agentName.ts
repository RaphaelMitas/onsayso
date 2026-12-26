import { UNKNOWN_AGENT } from './agentChoice';
import type { Agent } from './gateway';

const unknownAgent: Agent = { name: UNKNOWN_AGENT, verified: false };
const agentHosts = [
  { domain: 'claude.ai', name: 'Claude' },
  { domain: 'chatgpt.com', name: 'ChatGPT' },
  { domain: 'openai.com', name: 'ChatGPT' },
  { domain: 'cursor.com', name: 'Cursor' },
];

export function agentFrom(clientId: string): Agent {
  if (!URL.canParse(clientId)) return unknownAgent;
  const { protocol, hostname } = new URL(clientId);
  if (protocol !== 'https:') return unknownAgent;
  const known = agentHosts.find(({ domain }) => hostname === domain || hostname.endsWith(`.${domain}`));
  return { name: known?.name ?? hostname, verified: true };
}
