import { CopyBlock } from '../ui/Copy';

export function InviteMessage() {
  const message = `Hi everyone,

your AI agent can now use our company tools, with exactly the access you have.

1. Open ${window.location.origin} and sign in with your work email.
2. Choose "Connect an agent" and follow the steps for Claude, ChatGPT or Cursor.
3. Ask your agent: "What can I use here, and what could I ask for?"

If a tool is locked, ask for it there or let your agent ask. The person who runs the tool decides. You can see everything your agent did under "My activity".`;
  return <CopyBlock isProse label="Message to everyone" text={message} />;
}
