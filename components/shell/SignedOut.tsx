import { fetchQuery } from 'convex/nextjs';
import { api } from '@/convex/_generated/api';
import { isDemo } from '@/lib/demo';
import { Button } from '../ui/Button';
import { Front } from './Front';
import { Personas } from './Personas';

export async function SignedOut({ companyName }: { companyName: string }) {
  if (isDemo) {
    return (
      <Front title={`Look around as someone at ${companyName}`}>
        <div className="grid gap-2 text-soft">
          <p>
            People connect their AI agent once. It can use exactly the tools that person can. Locked tools turn into a
            request, and everything an agent does is recorded with a name.
          </p>
          <p>
            {companyName} is an invented bike rental company. Nothing here is real, so try anything. Mira is a good
            start: Claude has just asked for access to make a refund.
          </p>
        </div>
        <Personas personas={await fetchQuery(api.demo.personas)} />
      </Front>
    );
  }
  return (
    <Front title={`Sign in to ${companyName}`}>
      <p className="text-soft">
        See which tools you can use, ask for the ones you need, and let your AI agent use them with you.
      </p>
      <form action="/sign-in" className="flex flex-wrap gap-2">
        <Button type="submit" look="primary">
          Sign in
        </Button>
        <Button type="submit" formAction="/sign-up">
          Create an account
        </Button>
      </form>
    </Front>
  );
}
