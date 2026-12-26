import type { endingsIn, halfAnsweredWithin, reached } from './counts';
import { plural } from './describe';

const DAY_MINUTES = 24 * 60;
const FEW_ANSWERS = 10;

type Facts = {
  people: ReturnType<typeof reached>;
  answered: ReturnType<typeof halfAnsweredWithin>;
  changes: ReturnType<typeof endingsIn>;
  toolsWithoutOwner: number;
  stuck: number;
  hasNumbers: boolean;
};

export function nextStep({ people, answered, changes, toolsWithoutOwner, stuck, hasNumbers }: Facts) {
  if (toolsWithoutOwner > 0) {
    return `Name someone for ${plural(toolsWithoutOwner, 'tool that has', 'tools that have')} no active owner, because nobody there answers requests.`;
  }
  if (!hasNumbers) return 'Start with one group and up to three tools for 30 days, then look at this page again.';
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
  if (!people) return 'Bring in more people before you judge this, because too few have used it to show how many.';
  if (people.count * 2 < people.total) {
    return 'Show the people who have not tried it one task from their own work, because fewer than half have used it so far.';
  }
  const answers = answered ? ' and at least half of the requests were opened within a day' : '';
  return `Open the next group, because at least half of the company uses it${answers}.`;
}
