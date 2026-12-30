import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/server/validators/cf-worker';
import type { JsonSchemaType } from '@modelcontextprotocol/server';
import type { Doc } from '../_generated/dataModel';

const MAX_INPUT = 100_000;

export type ActionInput = Record<string, unknown>;

export function readInput(input: string): ActionInput {
  const value: ActionInput = JSON.parse(input);
  return value;
}

export function readSchema(schema: string): JsonSchemaType & { properties?: Record<string, JsonSchemaType> } {
  return JSON.parse(schema);
}

export function wrongIn(schema: string, input: string) {
  if (input.length > MAX_INPUT) return 'This input is too long.';
  const lenient = { ...readSchema(schema), required: [] };
  const checked = new CfWorkerJsonSchemaValidator().getValidator(lenient)(readInput(input));
  if (checked.valid) return null;
  const reason = (checked.errorMessage ?? '').split('; ').at(-1) ?? '';
  const [, field, detail] = /^#\/?([^:]*): (.*)$/.exec(reason) ?? [];
  if (!field) return detail ?? 'The input does not fit this action.';
  if (detail === 'False boolean schema.') return `There is no field "${field}".`;
  const hint = fieldsOf(schema).find(({ name }) => name === field)?.hint;
  const isPattern = detail.includes('match pattern') && hint;
  return isPattern ? `Field "${field}" does not fit. Expected: ${hint}.` : `Field "${field}": ${detail}`;
}

export function gapsIn(schema: string, input: string) {
  const sent = readInput(input);
  return fieldsOf(schema).filter(({ name, isRequired }) => isRequired && !Object.hasOwn(sent, name));
}

export const gapWords = (gaps: { name: string; hint: string }[]) =>
  gaps.map(({ name, hint }) => (hint ? `${name} (${hint})` : name)).join(', ');

export function inputProblem(schema: string, input: string) {
  const wrong = wrongIn(schema, input);
  if (wrong) return wrong;
  const gaps = gapsIn(schema, input);
  return gaps.length > 0 ? `Missing: ${gapWords(gaps)}.` : null;
}

function humanise(name: string) {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const asText = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));

export function fieldsOf(schema: string) {
  const { properties = {}, required = [] } = readSchema(schema);
  return Object.entries(properties).map(([name, { type, description, title }]) => ({
    name,
    label: typeof title === 'string' ? title : humanise(name),
    hint: typeof description === 'string' ? description : '',
    isNumber: type === 'number' || type === 'integer',
    isRequired: Array.isArray(required) && required.includes(name),
  }));
}

export function factsOf(schema: string, input: ActionInput) {
  const labels = new Map(fieldsOf(schema).map(({ name, label }) => [name, label]));
  const known = [...labels.keys()].filter((name) => Object.hasOwn(input, name));
  return [...new Set([...known, ...Object.keys(input)])].map((name) => ({
    label: labels.get(name) ?? humanise(name),
    value: asText(input[name]),
  }));
}

function fillLabel(template: string, input: ActionInput) {
  return template.replace(/\{(\w+)\}/g, (_, name: string) => (Object.hasOwn(input, name) ? asText(input[name]) : ''));
}

const MAX_IN_LABEL = 60;
const VALUES_IN_LABEL = 2;

export function labelOf(
  { confirmLabel, title, inputSchema }: Pick<Doc<'actions'>, 'confirmLabel' | 'title' | 'inputSchema'>,
  input: ActionInput,
) {
  const fields = [...(confirmLabel ?? '').matchAll(/\{(\w+)\}/g)];
  if (confirmLabel && fields.every(([, name]) => Object.hasOwn(input, name))) return fillLabel(confirmLabel, input);
  const values = factsOf(inputSchema, input)
    .map(({ value }) => value)
    .filter((value) => value !== '' && value.length <= MAX_IN_LABEL)
    .slice(0, VALUES_IN_LABEL);
  return values.length > 0 ? `${title}: ${values.join(', ')}` : title;
}
