import type { Doc } from '../_generated/dataModel';
import { readInput, readSchema } from './input';

const MAX_WHY = 200;
const field = {
  type: 'string',
  maxLength: MAX_WHY,
  description:
    'Why you do this, in one short plain sentence. The person reads it when they are asked for an OK. It is not sent to the tool.',
};

type Explained = Pick<Doc<'actions'>, 'level' | 'inputSchema'>;

function takesWhy({ level, inputSchema }: Explained) {
  return level === 'change' && !Object.hasOwn(readSchema(inputSchema).properties ?? {}, 'why');
}

export function schemaWithWhy(action: Explained) {
  const schema = readSchema(action.inputSchema);
  return takesWhy(action) ? { ...schema, properties: { ...schema.properties, why: field } } : schema;
}

export function splitWhy(action: Explained, sent: string): { input: string; why?: string } {
  const { why, ...input } = readInput(sent);
  if (why === undefined || !takesWhy(action)) return { input: sent };
  const words = typeof why === 'string' ? why.trim().slice(0, MAX_WHY) : '';
  return { input: JSON.stringify(input), why: words || undefined };
}
