import type { Doc } from '@/convex/_generated/dataModel';

type Browser = Doc<'tools'>['browser'];

export const ownSignIn = (name: string) => `Who can sign in to ${name} itself is decided in ${name}.`;

export const agentsOnly = (name: string) => `This opens ${name} for AI apps only. ${ownSignIn(name)}`;

export const isInBrowser = (browser: Browser) => browser === 'linked' || browser === 'here';

export const doorWords = (browser: Browser) =>
  isInBrowser(browser) ? 'in the browser and through AI apps' : 'through AI apps';

export function youGetWords({ name, browser }: { name: string; browser: Browser }) {
  if (browser === 'own') return agentsOnly(name);
  return isInBrowser(browser)
    ? 'You get it in the browser and for your AI apps together.'
    : 'You get it for your AI apps.';
}
