import { CopyBlock } from '../ui/Copy';
import type { Settings } from './CompanyForm';

export function InviteMessage({ settings }: { settings: Settings }) {
  const agents = settings.connected.agentSignIn ? 'Claude, ChatGPT or Cursor' : 'Claude or Cursor';
  const { origin } = window.location;
  const message = `Hi everyone,

your AI agent can now use our company tools, with exactly the access you have.

1. Open ${origin} and sign in with your work email.
2. Choose "Connect your AI app" and follow the steps for ${agents}.
3. Ask your agent: "What can I use here, and what could I ask for?"

If a tool is locked, ask for it there or let your agent ask. The person who runs the tool decides.

What your agent does here is recorded with your name. See exactly what: ${origin}/what-we-store`;
  return <CopyBlock isProse label="Message to everyone" text={message} />;
}
