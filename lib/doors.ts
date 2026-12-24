import type { Doc } from '@/convex/_generated/dataModel';

type Browser = Doc<'tools'>['browser'];

export const ownSignIn = (name: string) => `Who can sign in to ${name} itself is decided in ${name}.`;

export const agentsOnly = (name: string) => `This opens ${name} for agents only. ${ownSignIn(name)}`;

export const doorWords = (browser: Browser) =>
  browser === 'linked' ? 'in the browser and through agents' : 'through agents';

export function youGetWords({ name, browser }: { name: string; browser: Browser }) {
  if (browser === 'own') return agentsOnly(name);
  return browser === 'linked'
    ? 'You get it in the browser and for your agents together.'
    : 'You get it for your agents.';
}
