import type { Doc } from '../_generated/dataModel';
import type { Agent } from './gateway';

export const UNKNOWN_AGENT = 'Unknown AI app';

export const appOf = ({ name, keyId }: Pick<Agent, 'name' | 'keyId'>): string => keyId ?? name;

type Choice = Pick<Doc<'agentSettings'>, 'agent' | 'choice' | '_creationTime'>;
export type Caller = { agent: Agent; connectedSince: number | null };

export function choiceFor(choices: Choice[], caller?: Caller) {
  const forAll = choices.find((each) => each.agent === undefined);
  if (!caller || forAll?.choice === 'never') return forAll?.choice;
  const own = choices.find((each) => each.agent === appOf(caller.agent));
  const choice = own?.choice ?? forAll?.choice;
  if (choice !== 'run') return choice;
  if (caller.agent.name === UNKNOWN_AGENT) return undefined;
  const wasThere = caller.connectedSince !== null && forAll && caller.connectedSince < forAll._creationTime;
  return own || wasThere ? 'run' : undefined;
}
