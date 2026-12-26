import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';
import { peopleWords, plural } from '@/convex/lib/describe';
import { joinWords } from '@/lib/words';
import { BeforeYouSign } from '../report/BeforeYouSign';
import { ButtonLink } from '../ui/Button';
import { Section } from '../ui/Page';
import { Row, Rows } from '../ui/Rows';
import { decisionWords } from './decisionWords';
import { PilotNumbers } from './PilotNumbers';

type Week = FunctionReturnType<typeof api.overview.week>;

export function Pilot({ pilot }: { pilot: NonNullable<Week['pilot']> }) {
  const { groupName, people, tools, days, isOver } = pilot;
  return (
    <Section
      title={isOver ? 'The pilot is over' : `Pilot, day ${days} of 30`}
      note={`${groupName}, ${peopleWords(people)}, with ${joinWords(tools.map(({ name }) => name))}.`}
      aside={
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/overview/pilot">Message to send</ButtonLink>
          <ButtonLink href="/overview/pilot/end" look={isOver ? 'primary' : undefined}>
            End the pilot
          </ButtonLink>
        </div>
      }
    >
      <div className="grid gap-4">
        <PilotNumbers {...pilot} />
        <BeforeYouSign>What to measure and when to stop:</BeforeYouSign>
      </div>
    </Section>
  );
}

export function FinishedPilots({ pilots }: { pilots: Week['finished'] }) {
  return (
    <Rows label="Finished pilots">
      {pilots.map(({ id, groupName, days, decision, words }) => (
        <Row
          key={id}
          href={`/overview/pilot/${id}`}
          title={`${groupName}, ${plural(days, 'day', 'days')}: ${decisionWords[decision].toLowerCase()}`}
          meta={`“${words}”`}
        />
      ))}
    </Rows>
  );
}
