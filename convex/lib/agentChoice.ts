import type { Doc } from '../_generated/dataModel';
import type { Agent } from './gateway';

export const UNKNOWN_AGENT = 'Unknown AI app';

export const appOf = ({ name, keyId }: Pick<Agent, 'name' | 'keyId'>): string => keyId ?? name;

type Choice = Pick<Doc<'agentSettings'>, 'agent' | 'choice'>;

export function choiceFor(choices: Choice[], agent?: Agent) {
  const forAll = choices.find((each) => each.agent === undefined)?.choice;
  if (!agent || forAll === 'never') return forAll;
  return choices.find((each) => each.agent === appOf(agent))?.choice ?? forAll;
}
