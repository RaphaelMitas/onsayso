import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { plural } from '@/convex/lib/describe';
import { ChangeEndings } from '../report/ChangeEndings';
import { Numbers } from '../ui/Numbers';
import { Section } from '../ui/Page';
import { reachedWords, waitWords } from '../usage/words';

type Facts = Pick<NonNullable<FunctionReturnType<typeof api.pilots.finished>>, 'joined' | 'answered' | 'changes'>;

const ENOUGH = 5;
const TOO_FEW = `Hidden, because fewer than ${ENOUGH} people are behind it.`;

export function PilotNumbers({ joined, answered }: Omit<Facts, 'changes'>) {
  return (
    <Numbers
      label="The pilot in numbers"
      facts={[
        {
          label: 'Joined in: used one of these tools through an AI app',
          value: joined && `${reachedWords(joined)} people`,
          missing: `Too few to say without pointing at someone. It takes a group of ${ENOUGH * 2}, and ${ENOUGH} who joined in.`,
        },
        {
          label: 'From asking to yes, for half of the requests',
          value: answered && waitWords(answered),
          note: answered && `Out of ${plural(answered.count, 'yes', 'yeses')}.`,
          missing: TOO_FEW,
        },
      ]}
    />
  );
}

export function PilotChanges({ changes }: Pick<Facts, 'changes'>) {
  return (
    <Section title="When an AI app wanted to change something">
      {changes ? <ChangeEndings changes={changes} /> : <p className="text-soft">{TOO_FEW}</p>}
    </Section>
  );
}
