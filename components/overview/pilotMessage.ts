import { joinWords } from '@/lib/words';

export function pilotMessage({ origin, tools, days }: { origin: string; tools: string[]; days: number }) {
  return `Hi,

for the next ${days} days you can let your AI app work in ${joinWords(tools)}, with only the access you have.

1. Open ${origin} and sign in with your work email.
2. Choose "Connect your AI app" and follow the steps.
3. Try one task you did by hand this week, for example: "What can I use here, and what could I ask for?"

If something is locked, ask for it there. The person who runs the tool decides.

What your AI app does is recorded with your name, and you can see your own record. Who else can see what: ${origin}/what-we-store

After ${days} days we decide together if we go on. Tell me what did not work.`;
}
