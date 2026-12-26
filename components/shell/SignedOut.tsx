import { fetchQuery } from 'convex/nextjs';
import { api } from '@/convex/_generated/api';
import { isDemo } from '@/lib/demo';
import { DEMO_STAR } from '@/lib/demoStar';
import { Button } from '../ui/Button';
import { EnterAs } from '../watch/EnterAs';
import { anyStory, refundStory, Story } from '../watch/Story';
import { Front } from './Front';
import { Personas } from './Personas';

const TITLE = 'Your AI app asks. The owner says yes. The work gets done.';
const OUTCOME =
  'Everyone’s AI app can do real work in the company’s tools, with only the access that person has, and a name on every action.';

type SignedOutProps = { companyName: string; isPublicDemo: boolean };

export async function SignedOut({ companyName, isPublicDemo }: SignedOutProps) {
  if (isDemo) {
    return (
      <Front
        title={TITLE}
        aside={<Story cast={refundStory} />}
        below={
          <section>
            <h2 className="text-[15px] font-semibold">Or look around as</h2>
            <p className="mt-0.5 mb-3 text-soft">
              {companyName} is an invented bike rental company, so try anything.
              {isPublicDemo && ' Others may be trying it too, and it goes back to its start by itself.'}
            </p>
            <Personas personas={await fetchQuery(api.demo.personas)} inOneRow />
          </section>
        }
      >
        <p className="max-w-md text-base text-soft">{OUTCOME}</p>
        <EnterAs person={DEMO_STAR} next="/watch" className="min-h-11 px-5 text-base">
          Watch it happen, 1 minute
        </EnterAs>
      </Front>
    );
  }
  return (
    <Front title={TITLE} aside={<Story cast={anyStory} />}>
      <p className="max-w-md text-base text-soft">{OUTCOME}</p>
      <form action="/sign-in" className="flex flex-wrap gap-2">
        <Button type="submit" look="primary" className="min-h-11 px-5 text-base">
          Sign in to {companyName}
        </Button>
        <Button type="submit" formAction="/sign-up" className="min-h-11 px-4 text-base">
          Create an account
        </Button>
      </form>
    </Front>
  );
}
