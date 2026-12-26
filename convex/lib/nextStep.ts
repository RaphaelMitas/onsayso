import type { endingsIn, halfAnsweredWithin, reached } from './counts';
import type { Decision } from './describe';
import { decisionWords, plural } from './describe';

const DAY_MINUTES = 24 * 60;
const FEW_ANSWERS = 10;

type Facts = {
  people: ReturnType<typeof reached>;
  answered: ReturnType<typeof halfAnsweredWithin>;
  changes: ReturnType<typeof endingsIn>;
  toolsWithoutOwner: number;
  stuck: number;
  hasNumbers: boolean;
  pilot: { isOver: boolean } | null;
  lastPilot: { decision: Decision } | undefined;
};

export function lessonOf(pilot: Facts['lastPilot']) {
  if (!pilot || pilot.decision === 'goOn') return null;
  return `The last pilot ended with: ${decisionWords[pilot.decision]}. Solve that before you open more.`;
}

export function nextStep(facts: Facts) {
  const { people, answered, changes, toolsWithoutOwner, stuck, hasNumbers, pilot } = facts;
  const lesson = pilot ? null : lessonOf(facts.lastPilot);
  if (lesson) return lesson;
  if (pilot?.isOver) return 'The pilot is over. Decide if you go on, change something or stop.';
  if (toolsWithoutOwner > 0) {
    return `Name someone for ${plural(toolsWithoutOwner, 'tool that has', 'tools that have')} no active owner, because nobody there answers requests.`;
  }
  if (!hasNumbers && !pilot)
    return 'Start with one group and up to three tools for 30 days, then look at this page again.';
  if (answered && (answered.minutes === null || answered.minutes > DAY_MINUTES)) {
    return 'Ask the owners of the tools to name someone who answers for them when they are away, because more than half of the requests waited longer than a day.';
  }
  if (stuck > 0) {
    return `Have an admin answer ${plural(stuck, 'request that is', 'requests that are')} stuck, then ask why the owner did not.`;
  }
  const decided = changes ? changes.confirmed + changes.stopped + changes.expired : 0;
  if (changes && decided >= FEW_ANSWERS && (changes.stopped + changes.expired) * 4 >= decided) {
    return 'Find out why people did not let one in four changes go ahead before you open more tools.';
  }
  const who = pilot ? 'the people in the pilot group' : 'the people with an account here';
  if (!people)
    return `Bring in more people before you judge this, because too few of ${who} have used it to show how many.`;
  if (people.count * 2 < people.total) {
    return `Show those who have not tried it one task from their own work, because fewer than half of ${who} have used it so far.`;
  }
  const answers = answered ? ' and at least half of the requests were opened within a day' : '';
  const step = pilot ? 'Let the pilot run to its end, then plan the next group' : 'Open the next group';
  return `${step}, because at least half of ${who} have used it${answers}.`;
}
