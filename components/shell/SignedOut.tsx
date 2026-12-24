import { fetchQuery } from 'convex/nextjs';
import { api } from '@/convex/_generated/api';
import { isDemo } from '@/lib/demo';
import { DEMO_STAR } from '@/lib/demoStar';
import { Button } from '../ui/Button';
import { EnterAs } from '../watch/EnterAs';
import { Front } from './Front';
import { Personas } from './Personas';

export async function SignedOut({ companyName }: { companyName: string }) {
  if (isDemo) {
    return (
      <Front
        title="Watch an AI agent ask for access and finish the job"
        aside={
          <section>
            <h2 className="mb-2.5 text-[15px] font-semibold">Or look around as</h2>
            <Personas personas={await fetchQuery(api.demo.personas)} />
          </section>
        }
      >
        <div className="grid max-w-prose gap-3 text-base text-soft">
          <p>
            An agent can use the tools its person can use, and no others. When it hits a locked tool, it asks the owner.
            After a yes, it carries on. Every action is recorded with the person and the agent.
          </p>
          <p>{companyName} is an invented bike rental company, so try anything.</p>
        </div>
        <EnterAs person={DEMO_STAR} next="/watch" className="min-h-11 px-5 text-base">
          Watch it as Mira
        </EnterAs>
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
