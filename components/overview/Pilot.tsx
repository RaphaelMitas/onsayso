'use client';

import { useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '@/convex/_generated/api';
import { peopleWords } from '@/convex/lib/describe';
import { useRun } from '@/lib/useRun';
import { joinWords } from '@/lib/words';
import { BeforeYouSign } from '../report/BeforeYouSign';
import { Button, ButtonLink } from '../ui/Button';
import { Problem } from '../ui/Message';
import { Numbers } from '../ui/Numbers';
import { Section } from '../ui/Page';
import { usesWords } from '../usage/UsageBars';
import { reachedWords } from '../usage/words';

type PilotState = NonNullable<FunctionReturnType<typeof api.overview.week>['pilot']>;

export function Pilot({ pilot, minPeople }: { pilot: PilotState; minPeople: number }) {
  const { group, tools, day, days, connected, uses } = pilot;
  const end = useMutation(api.overview.endPilot);
  const { run, pending, problem } = useRun();
  const isOver = day > days;
  return (
    <Section
      title={isOver ? 'The pilot is over' : `Pilot, day ${day} of ${days}`}
      note={`${group.name}, ${peopleWords(group.size)}, with ${joinWords(tools.map(({ name }) => name))}.`}
      aside={
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/overview/pilot">Message to send</ButtonLink>
          <Button pending={pending} onClick={() => void run(async () => void (await end({})))}>
            End the pilot
          </Button>
        </div>
      }
    >
      <div className="grid gap-4">
        <Numbers
          label="The pilot in numbers"
          facts={[
            {
              label: 'Used an AI app here since the start',
              value: connected && reachedWords(connected),
              missing: `Too few to say without pointing at someone. The group needs ${minPeople * 2} people.`,
            },
            {
              label: 'Uses of these tools this month, by everyone',
              value: uses === null ? null : usesWords(uses),
              missing: `Hidden while fewer than ${minPeople} people use a tool.`,
            },
          ]}
        />
        <Problem>{problem}</Problem>
        <BeforeYouSign>
          {isOver ? 'Ending it closes nothing: the tools stay open. ' : ''}What to measure and when to stop:
        </BeforeYouSign>
      </div>
    </Section>
  );
}
